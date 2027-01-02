/**
 * Esquemes de validació de les peticions a l'API.
 * Els fa servir el servidor per validar i els clients per tipar els formularis.
 */
import { z } from 'zod';
import { EVENT_STATUSES, OPERATOR_ROLES, POS_KINDS, TAX_REGIMES } from './enums';
import { isValidCode, isValidUid, normalizeCode, normalizeUid } from './wristband';

const cents = z.number().int().nonnegative();
const positiveCents = z.number().int().positive();
const uuid = z.string().uuid();
const pin = z.string().regex(/^\d{4,6}$/, 'El PIN ha de tenir entre 4 i 6 xifres');
const slug = z
  .string()
  .min(3)
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Només minúscules, xifres i guions');
const vatRateBps = z.number().int().min(0).max(10000);
const commissionBps = z.number().int().min(0).max(10000);
/** Data ISO 8601 amb zona horària. (z.coerce.date() sol acceptaria null com a 1970-01-01.) */
const isoDate = z.string().datetime({ offset: true }).pipe(z.coerce.date());

// ---------- Autenticació ----------

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

// ---------- Entitats ----------

export const createOrganizationSchema = z.object({
  name: z.string().min(2).max(120),
  taxId: z.string().max(20).optional(),
  taxRegime: z.enum(TAX_REGIMES),
});
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export const createAdminUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(120),
  password: z.string().min(10, 'La contrasenya ha de tenir almenys 10 caràcters'),
});
export type CreateAdminUserInput = z.infer<typeof createAdminUserSchema>;

// ---------- Esdeveniments ----------

const eventBase = z.object({
  name: z.string().min(2).max(120),
  slug,
  startsAt: isoDate,
  endsAt: isoDate,
  wristbandPriceCents: cents.default(0),
  wristbandDepositCents: cents.default(0),
  maxBalanceCents: positiveCents.default(50000),
  offlineSaleLimitCents: cents.max(100000).default(2000),
  /** Període en què es pot retornar el saldo; sense dates, no hi ha devolucions. */
  refundsFrom: isoDate.nullable().default(null),
  refundsUntil: isoDate.nullable().default(null),
  /** Cost de gestió de cada devolució. */
  refundFeeCents: cents.max(100000).default(0),
});

/** Motiu pel qual el període de devolució no és vàlid, o null. */
export function refundPeriodError(from: Date | null, until: Date | null): string | null {
  if ((from === null) !== (until === null)) return 'El període de devolució necessita l’inici i el final';
  return from && until && until <= from ? 'El final del període de devolució ha de ser posterior a l’inici' : null;
}

export const createEventSchema = eventBase.refine((e) => e.endsAt > e.startsAt, {
  message: 'La data de final ha de ser posterior a la d’inici',
  path: ['endsAt'],
}).superRefine((e, ctx) => {
  const message = refundPeriodError(e.refundsFrom, e.refundsUntil);
  if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['refundsUntil'] });
});
export type CreateEventInput = z.infer<typeof createEventSchema>;

export const updateEventSchema = eventBase
  .omit({ slug: true })
  .partial()
  .extend({ status: z.enum(EVENT_STATUSES).optional() });
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

// ---------- Venedors i punts de venda ----------

export const createVendorSchema = z.object({
  name: z.string().min(2).max(120),
  organizationId: uuid.optional(),
  commissionBps: commissionBps.default(0),
});
export type CreateVendorInput = z.infer<typeof createVendorSchema>;

export const updateVendorSchema = createVendorSchema.partial();
export type UpdateVendorInput = z.infer<typeof updateVendorSchema>;

export const createPointOfSaleSchema = z
  .object({
    name: z.string().min(2).max(80),
    kind: z.enum(POS_KINDS),
    vendorId: uuid.optional(),
  })
  .refine((p) => p.kind === 'box_office' || p.vendorId !== undefined, {
    message: 'Les barres i cuines han de tenir un venedor',
    path: ['vendorId'],
  });
export type CreatePointOfSaleInput = z.infer<typeof createPointOfSaleSchema>;

export const updatePointOfSaleSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  /** Només per a barres i cuines. */
  vendorId: uuid.optional(),
  active: z.boolean().optional(),
});
export type UpdatePointOfSaleInput = z.infer<typeof updatePointOfSaleSchema>;

// ---------- Productes ----------

export const createProductSchema = z.object({
  vendorId: uuid,
  name: z.string().min(1).max(60),
  priceCents: positiveCents,
  vatRateBps: vatRateBps.default(1000),
  category: z.string().max(40).default('General'),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#3B6FB6'),
  sortOrder: z.number().int().default(0),
  destination: z.enum(['bar', 'kitchen']).default('bar'),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = createProductSchema
  .omit({ vendorId: true })
  .partial()
  .extend({ active: z.boolean().optional() });
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

// ---------- Operadors i terminals ----------

export const createOperatorSchema = z.object({
  name: z.string().min(2).max(60),
  pin,
  role: z.enum(OPERATOR_ROLES),
});
export type CreateOperatorInput = z.infer<typeof createOperatorSchema>;

export const updateOperatorSchema = z.object({
  name: z.string().min(2).max(60).optional(),
  pin: pin.optional(),
  role: z.enum(OPERATOR_ROLES).optional(),
  active: z.boolean().optional(),
});
export type UpdateOperatorInput = z.infer<typeof updateOperatorSchema>;

export const createTerminalSchema = z.object({
  name: z.string().min(2).max(60),
  pointOfSaleId: uuid,
});
export type CreateTerminalInput = z.infer<typeof createTerminalSchema>;

export const updateTerminalSchema = z.object({
  name: z.string().min(2).max(60).optional(),
  pointOfSaleId: uuid.optional(),
  active: z.boolean().optional(),
});
export type UpdateTerminalInput = z.infer<typeof updateTerminalSchema>;

export const pairTerminalSchema = z.object({
  pairingCode: z.string().transform((s) => s.trim().toUpperCase()),
  deviceName: z.string().max(80).default('Dispositiu'),
});
export type PairTerminalInput = z.infer<typeof pairTerminalSchema>;

export const operatorLoginSchema = z.object({
  operatorId: uuid,
  pin,
});
export type OperatorLoginInput = z.infer<typeof operatorLoginSchema>;

// ---------- Operacions de TPV ----------

/** Referència a una polsera: per UID NFC o per codi imprès (QR). */
export const wristbandRefSchema = z
  .object({
    uid: z.string().transform(normalizeUid).refine(isValidUid, 'UID NFC no vàlid').optional(),
    code: z.string().transform(normalizeCode).refine(isValidCode, 'Codi de polsera no vàlid').optional(),
  })
  .refine((w) => (w.uid === undefined) !== (w.code === undefined), {
    message: 'Cal indicar l’UID o el codi de la polsera, però no tots dos',
  });
export type WristbandRef = z.infer<typeof wristbandRefSchema>;

/**
 * L'identificador `id` el genera el terminal (UUID). Serveix per evitar duplicats:
 * si la mateixa petició arriba dues vegades, només es comptabilitza una.
 */
export const saleSchema = z.object({
  id: uuid,
  wristband: wristbandRefSchema,
  lines: z
    .array(z.object({ productId: uuid, quantity: z.number().int().min(1).max(99) }))
    .min(1)
    .max(50),
  clientCreatedAt: isoDate.optional(),
});
export type SaleInput = z.infer<typeof saleSchema>;

export const topupSchema = z.object({
  id: uuid,
  wristband: wristbandRefSchema,
  amountCents: positiveCents.max(100000),
  method: z.enum(['cash', 'card']),
  clientCreatedAt: isoDate.optional(),
});
export type TopupInput = z.infer<typeof topupSchema>;

export const activationSchema = z.object({
  id: uuid,
  wristband: wristbandRefSchema,
  method: z.enum(['cash', 'card']).default('cash'),
  clientCreatedAt: isoDate.optional(),
});
export type ActivationInput = z.infer<typeof activationSchema>;

/**
 * Devolució de tot el saldo pagat, en efectiu. Porta el saldo i el cost que ha vist l'operador:
 * si han canviat, el servidor la rebutja, perquè l'import acceptat ja no seria el que es lliura.
 */
export const refundSchema = z.object({
  id: uuid,
  wristband: wristbandRefSchema,
  paidCents: positiveCents,
  feeCents: cents,
  clientCreatedAt: isoDate.optional(),
});
export type RefundInput = z.infer<typeof refundSchema>;

/**
 * Venda feta sense connexió, que el terminal envia quan torna la xarxa.
 * Porta el preu que es va cobrar i l'operador que la va fer (pot ser que ja no tingui sessió).
 */
export const offlineSaleSchema = z.object({
  id: uuid,
  wristband: wristbandRefSchema,
  operatorId: uuid,
  lines: z
    .array(z.object({ productId: uuid, quantity: z.number().int().min(1).max(99), unitPriceCents: positiveCents.max(100000) }))
    .min(1)
    .max(50)
    // Cap venda sense connexió pot superar 1.000 €: evita imports absurds (i desbordaments) d'un terminal defectuós.
    .refine((lines) => lines.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0) <= 100000, 'Import massa alt per a una venda'),
  clientCreatedAt: isoDate,
});
export type OfflineSaleInput = z.infer<typeof offlineSaleSchema>;

export const openShiftSchema = z.object({
  id: uuid,
  openingFloatCents: cents.max(1_000_000),
});
export type OpenShiftInput = z.infer<typeof openShiftSchema>;

export const closeShiftSchema = z.object({
  declaredCashCents: cents.max(10_000_000),
  note: z.string().max(200).optional(),
});
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;

// ---------- Importació (CSV) ----------
// Els elements es relacionen pel nom (p. ex. el venedor d'un producte). Si ja n'hi ha un amb el mateix nom,
// s'actualitza; si no, es crea. Cada importació es fa sencera o no es fa (una sola transacció).

const rowsOf = <T extends z.ZodTypeAny>(row: T, max = 500) => z.object({ rows: z.array(row).min(1).max(max) });
const yesNo = z.boolean().optional();

export const importVendorsSchema = rowsOf(z.object({ name: z.string().trim().min(2).max(120), commissionBps: commissionBps.default(0) }));
export type ImportVendorsInput = z.infer<typeof importVendorsSchema>;

export const importPointsOfSaleSchema = rowsOf(
  z.object({ name: z.string().trim().min(2).max(80), kind: z.enum(POS_KINDS), vendorName: z.string().trim().max(120).optional(), active: yesNo }),
);
export type ImportPointsOfSaleInput = z.infer<typeof importPointsOfSaleSchema>;

export const importProductsSchema = rowsOf(
  z.object({
    vendorName: z.string().trim().min(1).max(120),
    name: z.string().trim().min(1).max(60),
    priceCents: positiveCents,
    vatRateBps: vatRateBps.default(1000),
    category: z.string().trim().max(40).default('General'),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .default('#3B6FB6'),
    sortOrder: z.number().int().default(0),
    destination: z.enum(['bar', 'kitchen']).default('bar'),
    active: yesNo,
  }),
  2000,
);
export type ImportProductsInput = z.infer<typeof importProductsSchema>;

export const importOperatorsSchema = rowsOf(
  z.object({ name: z.string().trim().min(2).max(60), role: z.enum(OPERATOR_ROLES), pin: pin.optional(), active: yesNo }),
);
export type ImportOperatorsInput = z.infer<typeof importOperatorsSchema>;

export const importTerminalsSchema = rowsOf(
  z.object({ name: z.string().trim().min(2).max(60), pointOfSaleName: z.string().trim().min(1).max(80), active: yesNo }),
);
export type ImportTerminalsInput = z.infer<typeof importTerminalsSchema>;

/** Registre previ de polseres (p. ex. la llista d'UID que dona el proveïdor). */
export const importWristbandsSchema = rowsOf(
  z
    .object({
      uid: z.string().transform(normalizeUid).refine(isValidUid, 'UID NFC no vàlid').optional(),
      code: z.string().transform(normalizeCode).refine(isValidCode, 'Codi de polsera no vàlid').optional(),
    })
    .refine((w) => w.uid !== undefined || w.code !== undefined, { message: 'Cal l’UID o el codi de la polsera' }),
  5000,
);
export type ImportWristbandsInput = z.infer<typeof importWristbandsSchema>;

export const voidSchema = z.object({
  id: uuid,
  movementId: uuid,
  reason: z.string().min(3).max(200),
});
export type VoidInput = z.infer<typeof voidSchema>;

export const wristbandStatusSchema = z.object({
  status: z.enum(['active', 'blocked', 'lost']),
});
export type WristbandStatusInput = z.infer<typeof wristbandStatusSchema>;
