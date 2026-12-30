/**
 * What a deleted person leaves behind. `contacts` cascades only the tables
 * that have a foreign key to it. Documents written about the person, the chat
 * with their profile, the "took part" marks on moments and open Review Queue
 * suggestions about them are joined by a plain id column, so they stayed in
 * the database after "Delete person ... cannot be undone", and an open
 * suggestion about nobody sat in the Review Queue for good.
 *
 * Moments themselves stay: they are events in the person's own life.
 */
export interface Leftover {
  table: string;
  column: string;
  /** Extra equality filter, e.g. only suggestions still open. */
  where?: [string, string];
}

export const PERSON_LEFTOVERS: Leftover[] = [
  { table: "person_documents", column: "person_id" },
  { table: "conversation_messages", column: "person_id" },
  { table: "moment_participants", column: "person_id" },
  { table: "review_queue", column: "target_entity_id", where: ["status", "pending"] },
];

interface DeleteQuery extends PromiseLike<{ error: unknown }> {
  eq: (column: string, value: string) => DeleteQuery;
}

export interface Deleter {
  from: (table: string) => { delete: () => DeleteQuery };
}

/** Best effort: the person is already gone, so a failure here is logged and never stops the delete. */
export async function removePersonLeftovers(client: Deleter, personId: string): Promise<string[]> {
  const failed: string[] = [];
  for (const { table, column, where } of PERSON_LEFTOVERS) {
    try {
      let query = client.from(table).delete().eq(column, personId);
      if (where) query = query.eq(where[0], where[1]);
      const { error } = await query;
      if (error) throw error;
    } catch (err) {
      failed.push(table);
      console.warn(`Could not clear ${table} for a deleted person`, err);
    }
  }
  return failed;
}
