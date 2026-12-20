import {
  customerCommandSchema,
  type CounterpartySubject,
  type CustomerCommand,
} from "@open-base/core/external/counterparty/domain/customer-command"
import { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"
import type { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"

type Context = Readonly<{
  customers: Pick<CustomerRepository, "load" | "isSubjectTaken" | "requireSubjectFree" | "save">
}>

/** 合成側が組織と人物の公開操作から用意する。取引先は組織と人物のcontextを直接読まない。 */
export type CustomerPreparation = Readonly<{
  /** 指す組織か人物が記録されているか。 */
  isKnownSubject: (subject: CounterpartySubject) => Promise<boolean>
  /** 指す組織か人物が記録されていることを、保存と同じバッチで確かめる文。 */
  requireKnownSubject: (subject: CounterpartySubject) => D1PreparedStatement
}>

/**
 * 取引先の版を一つ足す。主体の組織か人物は最初の版で記録されていることと、別の取引先が指していないことを読んで
 * 確かめ、保存と同じバッチでも確かめる。後の版では主体を変えない。
 */
export async function saveCustomer(
  c: Context,
  input: CustomerCommand,
  key: string,
  preparation: CustomerPreparation,
) {
  const command = customerCommandSchema.parse(input)
  const previous = await c.customers.load(command.id, command.expected_revision)
  if (!previous && command.expected_revision !== 0) return "customer_revision_conflict"
  const entity = CustomerEntity.change(previous, command)
  if (!entity) return "invalid_customer_transition"
  if (previous) return c.customers.save(entity, key, [])
  if (!(await preparation.isKnownSubject(command.subject))) return "counterparty_subject_not_found"
  if (await c.customers.isSubjectTaken(command.id, command.subject.id))
    return "counterparty_subject_taken"
  return c.customers.save(entity, key, [
    preparation.requireKnownSubject(command.subject),
    c.customers.requireSubjectFree(command.id, command.subject.id),
  ])
}
