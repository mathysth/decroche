import {
  db,
  NotFoundError,
  nowIso,
  readSetting,
  type SalePayment,
  type SaleSchedule,
  writeSetting,
} from '../../../sdk/server.js';
import {
  CONTRACT_TEXT_FIELDS,
  contractEnd,
  trackContract,
  type ContractTemplates,
  type ContractTextField,
  type SaleContract,
  type SaleContractSummary,
} from '../shared/contracts.js';

type ContractSnapshot = Omit<SaleContract, 'version' | 'finalizedAt' | 'acceptedOn' | 'signedAt'>;
interface ContractRow {
  snapshot: string;
  version: number;
  finalizedAt: string | null;
  acceptedOn: string | null;
  signedAt: string | null;
}

export function readContract(saleId: number): SaleContract | null {
  const row = db()
    .prepare(
      `SELECT snapshot, version, finalized_at AS finalizedAt, accepted_on AS acceptedOn, uploaded_at AS signedAt
      FROM sale_contracts LEFT JOIN signed_sale_documents ON contract_sale_id = sale_id WHERE sale_id = ?`,
    )
    .get(saleId) as ContractRow | undefined;
  if (!row) return null;
  const { snapshot, ...state } = row;
  return { ...(JSON.parse(snapshot) as ContractSnapshot), ...state };
}

export function contractSummary(saleId: number): SaleContractSummary | null {
  const contract = readContract(saleId);
  if (!contract) return null;
  const { title, finalizedAt, acceptedOn, signedAt } = contract;
  return { title, finalizedAt, acceptedOn, signedAt };
}

/** Accepté, le contrat dit ce qui est dû et quand */
export function contractSchedule(
  saleId: number,
  payments: SalePayment[],
  asOf: string,
): SaleSchedule | null {
  const contract = readContract(saleId);
  if (!contract?.acceptedOn) return null;
  const end = contractEnd(contract);
  const dueCents = trackContract(contract, contract.content, payments, asOf)
    .filter(({ dueOn }) => dueOn <= asOf)
    .reduce((sum, { remainingCents }) => sum + remainingCents, 0);
  return { dueCents, active: contract.startsOn <= asOf && (!end || end > asOf) };
}

/** Ce que le journal compare */
export function auditedContract(saleId: number) {
  const contract = readContract(saleId);
  return (
    contract && {
      values: {
        contractTitle: contract.title,
        contractStartsOn: contract.startsOn,
        contractMonths: contract.commitmentMonths,
        contractFirstRecurringOn: contract.firstRecurringOn,
        contractBalanceOn: contract.balanceOn,
        contractServices: contract.services,
        contractProviderTerms: contract.providerTerms,
        contractClientTerms: contract.clientTerms,
        contractEndTerms: contract.endTerms,
        contractClient: contract.content.client,
        contractLines: contract.content.lines,
        contractDepositPercent: contract.content.depositPercent,
        contractFinalizedAt: contract.finalizedAt,
        contractAcceptedOn: contract.acceptedOn,
        contractSignedAt: contract.signedAt,
      },
      marks: { underContract: true },
    }
  );
}

export function saveContract(saleId: number, version: number, snapshot: ContractSnapshot): boolean {
  const value = JSON.stringify(snapshot);
  const database = db();
  return (
    Number(
      version === 0
        ? database
            .prepare('INSERT OR IGNORE INTO sale_contracts (sale_id, snapshot) VALUES (?, ?)')
            .run(saleId, value).changes
        : database
            .prepare(
              `UPDATE sale_contracts SET snapshot = ?, version = version + 1
        WHERE sale_id = ? AND version = ? AND finalized_at IS NULL`,
            )
            .run(value, saleId, version).changes,
    ) === 1
  );
}

export function finalizeContract(saleId: number, version: number): boolean {
  return (
    Number(
      db()
        .prepare(
          `UPDATE sale_contracts SET finalized_at = ?, version = version + 1
    WHERE sale_id = ? AND version = ? AND finalized_at IS NULL`,
        )
        .run(nowIso(), saleId, version).changes,
    ) === 1
  );
}

export function acceptContract(saleId: number, acceptedOn: string): void {
  db()
    .prepare(
      `UPDATE sale_contracts SET accepted_on = ?, version = version + 1
    WHERE sale_id = ? AND finalized_at IS NOT NULL AND accepted_on IS NULL`,
    )
    .run(acceptedOn, saleId);
}

export function storeSignedContract(saleId: number, pdf: Buffer): { signedAt: string } {
  const signedAt = nowIso();
  db()
    .prepare(
      `INSERT INTO signed_sale_documents (contract_sale_id, pdf, uploaded_at) VALUES (?, ?, ?)
       ON CONFLICT (contract_sale_id) DO UPDATE SET pdf = excluded.pdf, uploaded_at = excluded.uploaded_at`,
    )
    .run(saleId, pdf, signedAt);
  return { signedAt };
}

export function readSignedContract(saleId: number): Buffer {
  const row = db()
    .prepare('SELECT pdf FROM signed_sale_documents WHERE contract_sale_id = ?')
    .get(saleId) as { pdf: Uint8Array } | undefined;
  if (!row) throw new NotFoundError('PDF signé introuvable');
  return Buffer.from(row.pdf);
}

/* ---- Modèles de clauses ------------------------------------------------------------------------------------------------- */

const keyFor = (field: ContractTextField) => `contract_template.${field}`;

export function contractTemplates(): ContractTemplates {
  const templates: ContractTemplates = {};
  for (const field of CONTRACT_TEXT_FIELDS) {
    const text = readSetting(keyFor(field));
    if (text) templates[field] = text;
  }
  return templates;
}
export const saveContractTemplate = (field: ContractTextField, text: string | null): void =>
  writeSetting(keyFor(field), text);
