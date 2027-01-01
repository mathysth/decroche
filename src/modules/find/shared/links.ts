/** What “Find” provides to other modules */
declare global {
  interface DecrocheEvents {
    /** A found record has just been kept; `leadId` is the client it became */
    'find.accepted': { itemId: number };
    /** A search has finished, or stopped */
    'find.finished': { searchId: number };
  }
  interface DecrocheServices {
    /** Throws NotFoundError if the current account has no access to these found records */
    'find.assert_items': (itemIds: readonly number[]) => void;
  }
  interface DecrocheUiServices {
    /** Address of a new search, with the request already written */
    'find.ask_url': (request: string, count: number) => string;
  }
  interface DecrocheHooks {
    /** Lines added to a record's notes when it becomes a client */
    'find.notes': { value: string[]; context: { itemId: number } };
  }
}

/**
 * `find.candidate_prep` slot: on a found record, in “Prepare the call”. The component receives `id` (the record),
 * `leadId` (the client it became, or null) and `disabled`; it emits `filled` if something is already noted there.
 */
export const CANDIDATE_PREP = 'find.candidate_prep';
