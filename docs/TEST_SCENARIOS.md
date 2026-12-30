# Menerio — End-to-End Test Scenarios

> **Last updated:** 2026-09-23

## Person conversation topics (2026-09-07)

Use two synthetic owners and test people only. See [CONTACT_TOPICS.md](CONTACT_TOPICS.md) for release boundaries.

- Create in the browser, list through MCP; create through MCP while the profile is already open and confirm refresh.
- Discuss a one-off and a recurring topic from each interface; close a recurring topic explicitly and verify history retains original wording after edits.
- Verify five-row priority preview, expanded list, archive, reopen, latest-event undo, keyboard focus, and 390px/light/dark layouts.
- Retry an acknowledged request and race two requests against one version. Reused IDs with different payloads fail. Inject event-insert failure and confirm no partial mutation.
- Verify different owners cannot read, write, reassign, or merge one another's topics. MCP also refuses hidden/sensitive people and keys without contacts scope.
- Merge people with existing topics and discussion history; race merge with capture; refuse merge into self until topics are reassigned. Delete a synthetic person and verify topic/event cascades.
- Disconnect refresh, reconnect, switch person/account, and verify no stale response or private cache leaks.
- Keep the Conversation tab usable. Ordinary people sync must not delete topics or create profile facts from them.

> **Note:** Test accounts must be provisioned per environment. Do not commit real credentials. The personas below use placeholder values — replace them with accounts you create locally or in your Supabase project.

---

## Test Personas

### Deferred note analysis regression workload

Use synthetic notes and labelled mock provider outputs for local tests. Never use customer content or change a production allowance to test exhaustion.

- Edit every twenty seconds for two minutes, then stop: saving continues immediately; each enrolled pipeline processes the final input after settlement.
- Edit continuously for thirty minutes: automatic starts are at least ten minutes apart; the last revision eventually completes.
- Repeat unchanged/manual requests and zero-action synthesis: no second provider call for completed input.
- Change completed attachment text without editing the note: analysis gets a new generation.
- Race clients and workers in actual PostgreSQL sessions: one owner, stale-token fencing, no lost newer generation and no cross-account reads/writes.
- Close/switch/hide the editor and reconnect an offline capture: preserve the final save and eligible Lexicon enrollment.
- Exhaust a synthetic allowance or fail its read: zero provider calls, distinct parked versus retry states.
- Repeat an unchanged saved profile and pending suggestions: normalization reuses its completed evaluation.
- Keep profile facts unchanged but change the normalization prompt/schema fixture: paid entry points reach the shared full-input check instead of skipping on the old profile-only record.
- Explicitly force a normalization backfill: the first pass requests manual re-evaluation; subsequent internal passes do not force another evaluation of unchanged input.
- Run scheduled normalization maintenance: retain its deterministic-only, dirty-subject queue scope without introducing paid archive scans.
- Delay mock executors: verify the two-slot cap, admission budget, acceptance versus completion and uncertain dispatch recovery.

Unit tests run with `npm test`. Real SQL tests require an explicitly supplied disposable database and are deliberately separate. See [NOTE_AI_ROLLOUT.md](NOTE_AI_ROLLOUT.md) for commands and the separately approved live canary; local fixtures do not prove production output quality or savings.

| Persona | Email (example) | Role | Purpose |
|---------|-----------------|------|---------|
| **Free User** | `free@example.test` | `free` | Validates core features and premium gates |
| **Premium User** | `premium@example.test` | `premium` | Validates premium/AI features |
| **Admin User** | `admin@example.test` | `admin` | Validates admin dashboard and user management |

> **Setup:** Create these users via `/auth` signup, then assign roles via Supabase SQL Editor or the Admin panel. Choose strong passwords and store them in your local password manager — never commit them.

---

## Section 1: Authentication & Onboarding

### TS-AUTH-001: Sign Up with Email/Password

- **Objective:** Validate new account creation
- **Preconditions:** No account exists for the test email
- **Steps:**
  1. Navigate to `/auth`
  2. Click the "Sign Up" tab
   3. Enter display name "Test Free User"
   4. Enter a test email and a strong password
   5. Observe password strength indicator updates
   6. Check "I agree to the Terms of Service and Privacy Policy"
   7. Click "Create Account"
- **Expected Outcome:** A "Check your email" confirmation panel replaces the form. Password strength shows "Strong" (4 bars).
- **Variations:** Try a short lowercase-only password (e.g. "abc"): indicator shows "Too short"

### TS-AUTH-002: Sign In with Email/Password

- **Objective:** Validate login and redirect
- **Preconditions:** Account exists and is confirmed
- **Steps:**
  1. Navigate to `/auth`
  2. Ensure "Sign In" tab is active
  3. Enter email and password for the Free User persona
  4. Click "Sign In"
- **Expected Outcome:** User is redirected to `/dashboard`. The dashboard's "Your Role" card shows "Free".
- **Variations:** 
  - Wrong password → toast "Invalid email or password. Please try again."
  - Navigate to `/auth?redirect=/dashboard/notes` → after sign-in, redirected to `/dashboard/notes`

### TS-AUTH-003: Sign In with OAuth (Google / GitHub)

- **Objective:** Validate OAuth sign-in buttons
- **Preconditions:** None
- **Steps:**
  1. Navigate to `/auth`
  2. Click "Continue with Google" button
- **Expected Outcome:** Browser redirects to Google OAuth consent screen. After authorization, user lands on `/dashboard`.
- **Variations:** Repeat with "Continue with GitHub"

### TS-AUTH-004: Password Reset Flow

- **Objective:** Validate forgot-password flow
- **Preconditions:** Account exists
- **Steps:**
  1. Navigate to `/auth`
  2. Click "Forgot password?" link
  3. Enter email address
  4. Click "Send Reset Link"
- **Expected Outcome:** Toast "Password reset email sent" appears. Email contains link to `/reset-password`.

### TS-AUTH-005: Update Password

- **Objective:** Validate password change in settings
- **Preconditions:** User is signed in
- **Steps:**
  1. Navigate to `/dashboard/settings`
  2. Scroll to "Change Password" section (on the "Account" tab)
  3. Enter new password with strength ≥ "Good"
  4. Confirm new password
  5. Click "Update Password"
- **Expected Outcome:** Toast "Password updated" appears. User can sign out and sign in with new password.

### TS-AUTH-006: Sign Out

- **Objective:** Validate logout
- **Preconditions:** User is signed in
- **Steps:**
  1. Click "Sign Out" at the bottom of the sidebar
- **Expected Outcome:** User is redirected to `/`. Attempting to navigate to `/dashboard` redirects to `/auth`.

### TS-AUTH-007: Protected Route Redirect

- **Objective:** Validate unauthenticated access is blocked
- **Preconditions:** User is NOT signed in
- **Steps:**
  1. Navigate directly to `/dashboard`
  2. Navigate directly to `/dashboard/notes`
  3. Navigate directly to `/dashboard/settings`
- **Expected Outcome:** Each navigation redirects to `/auth?redirect=<original_path>`. A loading spinner appears briefly before redirect.

### TS-AUTH-008: First Captures Wizard

- **Objective:** Validate onboarding wizard for new users
- **Preconditions:** User has the admin role and fewer than 5 notes, and has not finished the wizard before
- **Steps:**
  1. Sign in as new user
  2. Navigate to `/dashboard`
  3. Observe "First Captures" wizard overlay/card
  4. Follow wizard steps
- **Expected Outcome:** Wizard guides user through creating first notes. Wizard dismisses after completion or manual close.

---

## Section 2: Notes — Full CRUD Lifecycle

### TS-NOTES-001: Create a New Note

- **Objective:** Validate note creation
- **Preconditions:** User is signed in
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Click the "+" (Plus) button to create a new note
  3. Enter title: "E2E Test Note"
  4. Type content in the Tiptap editor: "This is an end-to-end test note with **bold** and *italic* text."
  5. Wait for auto-save (or observe save indicator)
- **Expected Outcome:** Note appears in the note list on the left. Title updates in real-time. Content persists after page refresh.

### TS-NOTES-002: Edit an Existing Note

- **Objective:** Validate note editing and auto-save
- **Preconditions:** At least one note exists
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Click on "E2E Test Note" in the list
  3. Change the title to "E2E Test Note — Updated"
  4. Add a new paragraph: "Updated content with a [task list]."
  5. Use the toolbar to add a task list item
  6. Wait 2 seconds for auto-save
- **Expected Outcome:** Note list updates with new title. Content persists. `updated_at` timestamp changes.

### TS-NOTES-003: Favorite / Unfavorite a Note

- **Objective:** Validate favorite toggle and filter
- **Preconditions:** At least one note exists
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Select "E2E Test Note — Updated"
  3. Click the star/favorite icon in the editor header
  4. Open the "Favorites" section in the note tree
- **Expected Outcome:** Note appears in Favorites filter. Star icon is filled/active. Clicking again removes from favorites.

### TS-NOTES-004: Pin a Note

- **Objective:** Validate pinned notes appear first
- **Preconditions:** At least 2 notes exist
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Select the second note in the list
  3. Click the pin icon ("Pin to top") in the editor toolbar
- **Expected Outcome:** Pinned note moves to the top of the note list. Pin icon visible on the note card.

### TS-NOTES-005: Trash and Restore a Note

- **Objective:** Validate soft-delete and restore flow
- **Preconditions:** At least one note exists
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Select a note
  3. Click the trash icon ("Move to trash") in the editor toolbar; confirm "Move to Trash"
  4. Open the "Trash" section in the note tree
  5. Select the trashed note
  6. Click "Restore" button
- **Expected Outcome:** Note disappears from "All Notes" when trashed. Appears in "Trash" filter. After restore, reappears in "All Notes".

### TS-NOTES-006: Permanently Delete a Note

- **Objective:** Validate hard delete from trash
- **Preconditions:** At least one note in trash
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Open the "Trash" section in the note tree
  3. Select a trashed note
  4. Click "Delete Forever" button
  5. Confirm in the alert dialog
- **Expected Outcome:** Toast "Note permanently deleted" appears. Note is removed from all views. Cannot be recovered.

### TS-NOTES-007: Rich Text Editing — Toolbar Features

- **Objective:** Validate all editor toolbar capabilities
- **Preconditions:** User has a note open in the editor
- **Steps:**
  1. Select text and apply: Bold, Italic, Underline, Strikethrough
  2. Change text alignment (left, center, right)
  3. Insert a heading (H1, H2, H3)
  4. Create a bullet list and numbered list
  5. Create a task list with checkboxes
  6. Insert a link
  7. Apply text highlight/color
  8. Insert a table
  9. Apply superscript and subscript
- **Expected Outcome:** Each formatting option applies correctly. Content saves and renders properly on page reload.

### TS-NOTES-008: Image Upload in Note

- **Objective:** Validate file upload handling
- **Preconditions:** User has a note open
- **Steps:**
  1. Drag a test image into the editor, or paste it
  2. Upload a test image (PNG, < 5MB)
  3. Wait for upload to complete
- **Expected Outcome:** Image appears inline in the note content. Image is stored in `note-attachments` bucket. Media analysis is triggered (pending status).

### TS-NOTES-009: Wikilink Autocomplete

- **Objective:** Validate `[[wikilink]]` syntax and autocomplete
- **Preconditions:** At least 2 notes exist
- **Steps:**
  1. Open a note in the editor
  2. Type `[[` to trigger autocomplete
  3. Start typing the title of another note
  4. Select from the autocomplete dropdown
- **Expected Outcome:** Autocomplete popover appears with matching notes. Selecting inserts a wikilink. The link is clickable and navigates to the target note.

### TS-NOTES-010: Search — ILIKE (Exact Match)

- **Objective:** Validate instant text search
- **Preconditions:** Multiple notes with distinct content
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Click the search icon
  3. Type "E2E Test" in the search field
  4. Ensure search mode is "Exact" (Type icon)
- **Expected Outcome:** Notes matching the query appear instantly. Results filter as user types. Clearing search restores full list.

### TS-NOTES-011: Search — Semantic (AI-powered)

- **Objective:** Validate vector-based semantic search
- **Preconditions:** Notes exist with embeddings (processed via AI)
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Click the search icon
  3. Switch to "Smart" search mode (Sparkles icon)
  4. Type a conceptual query like "personal goals for this year"
  5. Wait for results
- **Expected Outcome:** Results appear ranked by similarity score. Results may include notes that don't contain the exact words. AI credits are deducted.
- **Variations:** Test scope filter: "All", "Notes", "Media"

### TS-NOTES-012: Filter Notes by Entity Type

- **Objective:** Validate entity-type filter dropdown
- **Preconditions:** Notes exist with different entity types (person, event, idea, prompt, document, note)
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Click the filter/entity-type dropdown
  3. Select "Idea"
- **Expected Outcome:** Only notes with `entity_type = "idea"` are shown. Clearing filter shows all notes.

### TS-NOTES-013: Download Note as Markdown

- **Objective:** Validate single-note Markdown export
- **Preconditions:** A note exists with title, Markdown content, tags, and optional wikilinks
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Select the note
  3. Open the "More actions" menu (⋯) and click "Download Markdown"
- **Expected Outcome:** Browser downloads a `.md` file named after the note title. File contains YAML frontmatter and the current Markdown body.

### TS-NOTES-014: Source Mode Round Trip

- **Objective:** Validate Markdown source editing
- **Preconditions:** A note is open and editable
- **Steps:**
  1. Open the "More actions" menu (⋯) and click "Markdown source"
  2. Edit raw Markdown, including a checklist or wikilink
  3. Switch back to rich text mode
  4. Refresh the page
- **Expected Outcome:** Markdown changes persist without HTML conversion artifacts. Checklists and wikilinks render correctly.

### TS-NOTES-015: Process Note with AI

- **Objective:** Validate AI note processing (tagging, classification)
- **Preconditions:** User has AI credits. A note with substantive content exists.
- **Steps:**
  1. Open a note with at least 2 paragraphs of content
  2. Open the "More actions" menu (⋯) and click "Classify with AI" (shown only while the note has no type)
  3. Wait for processing to complete
- **Expected Outcome:** Note metadata is populated: entity_type, tags, topics, people, sentiment, summary. The "Note Metadata" panel shows extracted data. AI credits are deducted.

### TS-NOTES-016: External Note — Read-Only Toolbar

- **Objective:** Validate that external (synced) notes show a simplified read-only action bar instead of the full editor toolbar
- **Preconditions:** An external note exists (synced from Querino via `receive-note`)
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Select an external note (identified by the orange source-app badge)
  3. Observe the toolbar area above the editor content
- **Expected Outcome:** No rich-text formatting toolbar (bold, italic, headings, etc.) is shown. Instead, a read-only bar displays: 🔒 lock icon, "Synced from {source_app}" label, "Open in {app}" button (if `source_url` exists), and "Duplicate to edit" button.

### TS-NOTES-017: External Note — Open in Source App

- **Objective:** Validate one-click jump to the originating app
- **Preconditions:** An external note with a `source_url` exists
- **Steps:**
  1. Open the external note
  2. Click "Open in {app}" button in the read-only bar
- **Expected Outcome:** A new browser tab opens with the `source_url`, navigating to the note in Querino.

### TS-NOTES-018: External Note — Duplicate to Local Note

- **Objective:** Validate duplicating an external note to create a local editable copy
- **Preconditions:** An external note exists
- **Steps:**
  1. Open the external note
  2. Click "Duplicate to edit" in the read-only bar
  3. Wait for the duplication to complete
- **Expected Outcome:** Toast "Duplicated to a local note" appears. User is navigated to the new note. The new note title is "{original title} (copy)", has the same content and tags, and is NOT external (full editor toolbar is visible, note is editable).

### TS-NOTES-019: External Note — Structured Fields & Patch

- **Objective:** Validate the External Note Panel for viewing/editing structured fields
- **Preconditions:** An external note with structured fields exists
- **Steps:**
  1. Open the external note
  2. Scroll to the External Note Panel (sync status, structured fields, related items)
  3. Click the pencil icon next to a structured field
  4. Edit the value and press Enter
- **Expected Outcome:** A patch request is sent to the source app. Loading spinner appears during the request. Success toast confirms the patch was sent.

---

## Section 3: Note Sharing

### TS-SHARE-001: Share a Note (Generate Public Link)

- **Objective:** Validate Evernote-style public sharing
- **Preconditions:** User has at least one note
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Select a note
  3. Click "More actions" menu (⋯) → "Share publicly"
  4. Observe clipboard notification
- **Expected Outcome:** Toast "Public link copied to clipboard" appears. A "Shared" badge (globe icon) appears in the editor header. The overflow menu now shows "Copy public link" and "Stop sharing" instead of "Share publicly".

### TS-SHARE-002: Access Shared Note as Anonymous User

- **Objective:** Validate public note viewer
- **Preconditions:** A note has been shared (TS-SHARE-001)
- **Steps:**
  1. Copy the shared URL from clipboard
  2. Open an incognito/private browser window
  3. Paste and navigate to the shared URL (format: `/shared/<token>`)
- **Expected Outcome:** Note renders in a clean, read-only view showing title, content, tags, and dates. No login required. "Powered by Menerio" branding visible. No edit controls.

### TS-SHARE-003: Stop Sharing a Note

- **Objective:** Validate share revocation
- **Preconditions:** A note is currently shared
- **Steps:**
  1. Open the shared note in the editor
  2. Click "More actions" menu (⋯) → "Stop sharing"
  3. In incognito window, try to access the previously shared URL
- **Expected Outcome:** "Shared" badge disappears from editor. The public URL now shows "Note not found" or 404 state.

---

## Section 4: Contacts (People)

### TS-PEOPLE-001: Create a Contact

- **Objective:** Validate contact creation
- **Preconditions:** User is signed in
- **Steps:**
  1. Navigate to `/dashboard/people`
  2. Click "Add person" (Plus icon)
  3. Enter Name "Jane Doe"
  4. Click "Create"
- **Expected Outcome:** The person appears in the People list.

### TS-PEOPLE-002: View Contact Detail

- **Objective:** Validate contact detail view with interactions
- **Preconditions:** At least one contact exists
- **Steps:**
  1. Navigate to `/dashboard/people`
  2. Click on "Jane Doe" contact card
- **Expected Outcome:** Detail view shows the person header and the Profile, Groups, Conversation, Timeline and Documents tabs, with related notes on the Profile tab.

### TS-PEOPLE-003: Edit a Contact

- **Objective:** Validate contact update
- **Preconditions:** At least one contact exists
- **Steps:**
  1. Open contact detail for "Jane Doe"
  2. Click "Edit" and change the name or add an alias
  3. Save changes
- **Expected Outcome:** Updated fields persist after refresh.

### TS-PEOPLE-004: Delete a Contact

- **Objective:** Validate contact deletion
- **Preconditions:** At least one contact exists
- **Steps:**
  1. Open contact detail
  2. Click Delete (Trash icon)
  3. Confirm deletion
- **Expected Outcome:** Contact is removed from the list. Associated interactions are cascade-deleted.

### TS-PEOPLE-005: Search Contacts

- **Objective:** Validate contact search
- **Preconditions:** Multiple contacts exist
- **Steps:**
  1. Navigate to `/dashboard/people`
  2. Type "Jane" in the search field
- **Expected Outcome:** Only contacts matching "Jane" are shown.

### TS-PEOPLE-006: Log a Contact Interaction

- **Objective:** Validate interaction logging
- **Preconditions:** At least one contact exists
- **Steps:**
  1. Log the interaction through the MCP `log_interaction` tool (the person page has no interaction logging UI)
- **Expected Outcome:** Interaction appears in the contact's interaction history with correct date and type.

### TS-PEOPLE-007: Merge Duplicate Contacts

- **Objective:** Validate contact merge flow
- **Preconditions:** Two contacts exist that represent the same person (e.g. "Jane Doe" and "Jane D.")
- **Steps:**
  1. Navigate to `/dashboard/people`
  2. Open one of the duplicates and observe the Duplicate Hints suggestion
  3. Click "Merge" and pick the canonical contact
  4. Confirm the merge dialog
- **Expected Outcome:** Source contact is marked `merged_into` the target. Notes, interactions, profile entries, and relationships re-point to the canonical contact. Source no longer appears in the People list.

### TS-PEOPLE-008: Contact Profile Tab — Seed & Edit Categories

- **Objective:** Validate per-contact profile system
- **Preconditions:** A contact exists with no profile categories yet
- **Steps:**
  1. Open the contact detail and switch to the "Profile" tab
  2. Note that no categories exist until a fact is added
  3. Add an entry under "Identity & Basics" (label: "Hometown", value: "Berlin")
  4. Add a custom category "Side Projects" with scope "Professional only"
  5. Edit and delete an entry
- **Expected Outcome:** A category appears once a fact is added to it. Entries persist. Profile completeness ring updates.

### TS-PEOPLE-009: Contact Profile Suggestions from Notes

- **Objective:** Validate AI suggestions for a specific contact
- **Preconditions:** Multiple notes mention the contact by name. AI credits available.
- **Steps:**
  1. Open the contact's Profile tab
  2. Trigger "Enrich from notes & timeline" (or save a note that mentions the contact to fire `process-note`)
  3. Open `/dashboard/review-queue`
- **Expected Outcome:** `add_profile_entry` items for that contact appear in the Review Queue with category, label, value, and source note link.

### TS-PEOPLE-010: Auto-Link People by Name (Fuzzy)

- **Objective:** Validate that processed notes auto-link to existing people by fuzzy name match (Levenshtein ≤ 2)
- **Preconditions:** A contact "Jane Doe" exists; AI credits available
- **Steps:**
  1. Create a note containing "Talked to Jane Do today about the project"
  2. Wait for `process-note` to finish
- **Expected Outcome:** The note's `metadata.matched_people` includes Jane Doe's contact id. The note shows up under Jane's Timeline / linked notes. No duplicate contact is created in the Review Queue.

### TS-PEOPLE-011: Person Documents (Long-Term Memory)

- **Objective:** Validate the per-person documents tab and embedding-backed memory
- **Preconditions:** A contact exists
- **Steps:**
  1. Open the contact → Documents tab
  2. Click "Add Memory" under Long-term Memory, enter title and content, then Save
  3. Open the contact → Conversation tab and ask a question that requires that document
- **Expected Outcome:** Document is embedded (`person_documents.embedding`). The Conversation answer cites the document via `match_person_documents`.

### TS-PEOPLE-012: Person Conversation (Per-Contact Chat)

- **Objective:** Validate per-person AI chat
- **Preconditions:** A contact with at least one note or document; AI credits available
- **Steps:**
  1. Open the contact → Conversation tab
  2. Ask a question about the contact
- **Expected Outcome:** AI replies using the contact's notes, documents, and profile entries as context. Credits are deducted.

### TS-PEOPLE-013: Person Groups Tab

- **Objective:** Validate the per-person groups overview
- **Preconditions:** The contact is a member of at least one group
- **Steps:**
  1. Open the contact → Groups tab
- **Expected Outcome:** All groups the person belongs to are listed with stage, priority, and a link to the group.

---

## Section 5: People Relationships

### TS-REL-001: Add a Relationship Manually (Contact ↔ Contact)

- **Objective:** Validate manual relationship creation between two contacts
- **Preconditions:** At least two contacts exist (e.g. "Max" and "Michael")
- **Steps:**
  1. Open Max's contact, switch to the Profile tab
  2. Locate the "Relationships" section at the top
  3. Click "Add"
  4. Pick label "employee", target type "A contact", target person "Michael"
  5. Click "Add"
- **Expected Outcome:** A row "Employee: Michael" appears in the "Professional & service contacts" card (expand it).

### TS-REL-002: Add a Self-Relationship

- **Objective:** Validate relationships involving the logged-in user
- **Preconditions:** At least one contact exists
- **Steps:**
  1. Open a contact's Profile tab
  2. In Relationships, click "Add"
  3. Pick label "mentor", target type "Me ({your name})"
  4. Save
- **Expected Outcome:** A row in the "Professional & service contacts" card shows the user's display name as the linked target, navigating to `/dashboard/profile`. The same relationship is visible from the user's own Profile page (mirrored perspective).

### TS-REL-003: Custom Relationship Label

- **Objective:** Validate the custom label override
- **Preconditions:** Two contacts exist
- **Steps:**
  1. Add a relationship and type a value into the "Custom label" field (e.g. "rowing partner")
  2. Save
- **Expected Outcome:** The custom label is shown in the badge instead of the standard one.

### TS-REL-004: Edit and Delete a Relationship

- **Objective:** Validate edit / delete actions
- **Preconditions:** At least one relationship exists
- **Steps:**
  1. Hover the relationship row
  2. Click pencil → change label → Update
  3. Click trash → confirm
- **Expected Outcome:** Edit updates label and persists. Delete removes the row and the inverse paired record (if any).

### TS-REL-005: Perspective-Aware Display

- **Objective:** Validate that labels invert when viewed from the other side
- **Preconditions:** A relationship "Max → employee → Michael" exists
- **Steps:**
  1. View Max's profile — observe the displayed label
  2. View Michael's profile — observe the displayed label
- **Expected Outcome:** Max's profile shows "Employer: Michael". Michael's profile shows "Employee: Max". Same row, opposite perspectives.

### TS-REL-006: LLM-Suggested Relationship via Review Queue

- **Objective:** Validate AI extraction of relationships into the Review Queue
- **Preconditions:** AI credits available; two contacts (or names) exist
- **Steps:**
  1. Create or edit a note containing wording like "Max is Michael's employee"
  2. Save and wait for `process-note` to finish
  3. Open `/dashboard/review-queue`
- **Expected Outcome:** An `add_relationship` suggestion appears with the proposed label pair and the two people. Keeping it creates the forward record and queues the inverse "suggested mirror" suggestion.

### TS-REL-007: Relationship Deduplication

- **Objective:** Validate the system prevents duplicate edges
- **Preconditions:** A relationship "Max ↔ Michael (employee)" already exists
- **Steps:**
  1. Try to add the exact same relationship again from the UI
- **Expected Outcome:** Toast "This relationship already exists". No duplicate row is created.

---

## Section 6: Review Queue

### TS-RQ-001: Open Review Queue

- **Objective:** Validate page renders and badge syncs
- **Preconditions:** AI has produced at least one pending suggestion
- **Steps:**
  1. Observe the sidebar — "Review Queue" should show a numeric badge
  2. Navigate to `/dashboard/review-queue`
- **Expected Outcome:** Pending items list renders. Sidebar badge count matches the list count. The badge refreshes roughly every 60 seconds; the list itself does not poll.

### TS-RQ-002: Accept an `add_contact` Suggestion

- **Objective:** Validate contact creation via Review Queue
- **Preconditions:** A pending `add_contact` item exists
- **Steps:**
  1. Click "Keep" on the suggestion
- **Expected Outcome:** New contact created. People page updates immediately (React Query cache invalidated). Item moves out of the pending list.

### TS-RQ-003: Accept an `add_alias` Suggestion

- **Objective:** Validate alias merging into an existing contact
- **Preconditions:** A pending `add_alias` item references an existing contact
- **Steps:**
  1. Click "Keep" on the suggestion
- **Expected Outcome:** The alias is appended to the contact's `aliases` array (no duplicates).

### TS-RQ-004: Accept an `add_profile_entry` Suggestion

- **Objective:** Validate profile fact insertion
- **Preconditions:** A pending `add_profile_entry` item exists for self or a contact
- **Steps:**
  1. Click "Keep" on the suggestion
- **Expected Outcome:** If the suggested category is missing for the target, only that one category is created. The entry is inserted under the suggested category. Profile completeness updates.

### TS-RQ-005: Accept an `add_moment` Suggestion

- **Objective:** Validate timeline moment extraction
- **Preconditions:** A pending `add_moment` item ("Timeline Moment") exists with a title and a date
- **Steps:**
  1. Click "Keep" on the suggestion
- **Expected Outcome:** A moment is created with `source: "note_auto"` and linked to every participant that has a contact. The item is marked kept and points at the new moment. If the participants cannot be linked, the moment still exists and a warning says so. A suggestion without a title or date is refused with "Incomplete moment suggestion".

### TS-RQ-006: Accept an `add_relationship` Suggestion (Mirror)

- **Objective:** Validate the suggested-mirror workflow
- **Preconditions:** A pending `add_relationship` suggestion exists
- **Steps:**
  1. Click "Keep"
  2. Stay on the Review Queue page
- **Expected Outcome:** The forward relationship row is inserted in `contact_relationships`. For an asymmetric label, a new pending item for the inverse relationship appears in the Review Queue for the other person.

### TS-RQ-007: Roll Back vs. Never Again

- **Objective:** Validate the three-option resolution model
- **Preconditions:** Pending suggestions exist
- **Steps:**
  1. Click "Roll Back" on one item
  2. Click "Never Again" on another item
- **Expected Outcome:** "Roll Back" undoes the change, marks the item removed, and leaves room for it to be suggested again. "Never Again" undoes the change and records a block in `ai_suggestion_suppressions`, so re-running extraction does not re-create the same item.

### TS-RQ-008: Source Note Link

- **Objective:** Validate traceability back to the note
- **Preconditions:** A suggestion has a `source_note_id`
- **Steps:**
  1. Click the source-note link on the suggestion card
- **Expected Outcome:** Navigates to `/dashboard/notes/<id>` with the source note open.

---

## Section 7: Groups

### TS-GROUPS-001: Create a Group from Template

- **Objective:** Validate group creation and template defaults
- **Preconditions:** User is signed in
- **Steps:**
  1. Navigate to `/dashboard/groups`
  2. Create a new Group using the Dream 100 template
  3. Enter name and description (the purpose comes from the template)
- **Expected Outcome:** Group is created with slug, stages, template fields, and default goals. User lands on `/dashboard/groups/<slug>`.

### TS-GROUPS-002: Add and Move Group Members

- **Objective:** Validate membership lifecycle
- **Preconditions:** A group and at least one contact exist
- **Steps:**
  1. Open the group detail page
  2. Add an existing person as a member
  3. Move the member between pipeline stages
  4. Open the member sheet
- **Expected Outcome:** Membership appears in Pipeline and List views. Stage, position, priority, reason, notes, and next-step area persist.

### TS-GROUPS-003: Import Members from Structured Note

- **Objective:** Validate deterministic table/list import
- **Preconditions:** A note exists with a Markdown table or numbered list containing names, links, relevance, and first steps
- **Steps:**
  1. Open a matching group
  2. Run the AI/member suggestion import from notes
  3. Confirm/import suggested rows
- **Expected Outcome:** Members are created or matched without duplicates. Order is preserved in `position`; extracted links, relevance, and first steps are saved on membership attributes.

### TS-GROUPS-004: Generate Group Briefing

- **Objective:** Validate AI briefing generation
- **Preconditions:** Group has members, notes, and interactions
- **Steps:**
  1. Open the Briefing tab
  2. Generate a briefing
- **Expected Outcome:** Briefing appears with recent movement, stale members, priorities, and suggested next actions. AI credits are deducted.

### TS-GROUPS-005: Group Lexicon Link

- **Objective:** Validate operational group ↔ synthesized Lexicon page navigation
- **Preconditions:** A group exists with a Lexicon page
- **Steps:**
  1. Open the Group About tab
  2. Click the Lexicon link
  3. From the Lexicon group page, click “View as Group”
- **Expected Outcome:** Navigation works in both directions without losing slug state.

---

## Section 9: Lexicon

### TS-LEXICON-001: Open Lexicon Index

- **Objective:** Validate Lexicon index rendering
- **Preconditions:** User has at least one Lexicon page
- **Steps:**
  1. Navigate to `/lexicon`
- **Expected Outcome:** Pages are grouped by type and can be opened by slug.

### TS-LEXICON-002: View Lexicon Page Sources and Backlinks

- **Objective:** Validate source traceability and backlinks
- **Preconditions:** A Lexicon page has at least one source note and one incoming link
- **Steps:**
  1. Open `/lexicon/<slug>`
  2. Inspect Sources and Backlinks sections
  3. Open a source note
- **Expected Outcome:** Sources show note title/date/content preview and navigate to the source note. Backlinks navigate to linking pages.

### TS-LEXICON-003: Edit Lexicon Page and View Revision

- **Objective:** Validate manual edits and revision audit trail
- **Preconditions:** A Lexicon page exists
- **Steps:**
  1. Click Edit
  2. Change content and save
  3. Open revisions
- **Expected Outcome:** Content saves, a `manual_edit` revision appears, and diff view shows previous/new content.

### TS-LEXICON-004: Legacy Wiki Redirects

- **Objective:** Validate backwards compatibility
- **Steps:**
  1. Navigate to `/wiki`
  2. Navigate to `/wiki/example-slug`
- **Expected Outcome:** Routes redirect to `/lexicon` and `/lexicon/example-slug`.

---

## Section 10: Knowledge Graph

### TS-GRAPH-001: View Knowledge Graph

- **Objective:** Validate graph rendering
- **Preconditions:** User has multiple notes with connections
- **Steps:**
  1. Navigate to `/dashboard/graph`
  2. Wait for graph to load
- **Expected Outcome:** Interactive force-directed graph renders with nodes (notes) and edges (connections). Node labels show note titles.

### TS-GRAPH-002: Search and Filter Graph

- **Objective:** Validate graph search
- **Preconditions:** Graph has loaded
- **Steps:**
  1. Type a note title in the graph search field
  2. Observe highlighted node
- **Expected Outcome:** Matching node is highlighted/focused. Graph pans to center the found node.

### TS-GRAPH-003: Click Graph Node to Open Note

- **Objective:** Validate graph → note navigation
- **Preconditions:** Graph has loaded
- **Steps:**
  1. Click on a node in the graph
  2. Click "Open Note" or the external link icon
- **Expected Outcome:** Browser navigates to `/dashboard/notes/<noteId>` with the note open in the editor.

### TS-GRAPH-004: Orphan Notes Detection

- **Objective:** Validate orphan note detection panel
- **Preconditions:** At least one note with no connections exists
- **Steps:**
  1. Navigate to `/dashboard/graph`
  2. Observe the Orphan Notes panel
- **Expected Outcome:** Orphan notes are listed. Clicking one navigates to the note.

### TS-GRAPH-005: Export Graph Data

- **Objective:** Validate graph export
- **Preconditions:** Graph has loaded
- **Steps:**
  1. Click the "Export" button on the graph page
  2. Select export format
- **Expected Outcome:** Graph data downloads in the selected format.

---

## Section 11: Media Library

### TS-MEDIA-001: View Media Library

- **Objective:** Validate media library page
- **Preconditions:** User has notes with embedded images or PDFs
- **Steps:**
  1. Navigate to `/dashboard/media`
  2. Observe the grid of media items
- **Expected Outcome:** Grid shows thumbnails with AI descriptions and parent note titles. Status bar shows "X analyzed, Y pending, Z failed".

### TS-MEDIA-002: Search Media by Content

- **Objective:** Validate media-specific search
- **Preconditions:** Media items with completed analysis exist
- **Steps:**
  1. Navigate to `/dashboard/media`
  2. Type a search query in the search bar (e.g., "screenshot")
- **Expected Outcome:** Media items matching the query are shown. Search filters by description, topics, and extracted text.

### TS-MEDIA-003: Filter Media by Type

- **Objective:** Validate media type filtering
- **Preconditions:** Media items of different types exist
- **Steps:**
  1. Navigate to `/dashboard/media`
  2. Use the content type filter dropdown
  3. Select "screenshot"
- **Expected Outcome:** Only items whose analysed content type is screenshot are shown.

### TS-MEDIA-004: Click Media to Navigate to Parent Note

- **Objective:** Validate media → note navigation
- **Preconditions:** At least one analyzed media item exists
- **Steps:**
  1. Navigate to `/dashboard/media`
  2. Click on a media item card, then click "Open note" in the detail dialog
- **Expected Outcome:** Browser navigates to `/dashboard/notes/<parentNoteId>`.

### TS-MEDIA-005: Batch Media Analysis (Backfill)

- **Objective:** Validate batch analysis trigger
- **Preconditions:** Unanalyzed media exists
- **Steps:**
  1. Navigate to `/dashboard/media`
  2. In the Batch Media Analysis card, click "Scan", then "Start analysis"
  3. Wait for processing
- **Expected Outcome:** Pending items transition to "processing" then "complete". Progress indicator updates. AI credits are deducted.

---

## Section 12: Weekly Review

### TS-REVIEW-001: Generate Weekly Review

- **Objective:** Validate AI-powered weekly review
- **Preconditions:** User has notes created in the past week. AI credits available.
- **Steps:**
  1. Navigate to `/dashboard/review`
  2. Select a period (Last 7, 14 or 30 days)
  3. Click "Create Review" (Sparkles icon)
  4. Wait for AI processing
- **Expected Outcome:** Review card displays with summary, trends, and highlights from the week's notes. AI credits deducted.

### TS-REVIEW-002: View Past Reviews

- **Objective:** Validate review history
- **Preconditions:** At least one review has been generated
- **Steps:**
  1. Navigate to `/dashboard/review`
  2. Browse to a previous week
- **Expected Outcome:** Previously generated review loads and displays.

---

## Section 13: User Profile System

### TS-PROFILE-001: Seed Default Categories

- **Objective:** Validate auto-seeding on first visit
- **Preconditions:** User has never visited profile page (no categories exist)
- **Steps:**
  1. Navigate to `/dashboard/profile`
  2. Observe welcome state / initial seeding
- **Expected Outcome:** 17 categories are seeded (via "Get Started"), including Identity & Basics, Professional Life, Health & Wellness, Personality & Values, Principles & Operating System, Goals & Aspirations, Preferences & Quirks. Completeness indicator shows 0%.

### TS-PROFILE-002: Add a Profile Entry

- **Objective:** Validate entry creation
- **Preconditions:** Profile categories are seeded
- **Steps:**
  1. Navigate to `/dashboard/profile`
  2. Find "Identity & Basics" category
  3. Open the category's actions menu and click "Add entry"
  4. Enter label "Full Name", value "Test User"
  5. Optionally link a note
  6. Save
- **Expected Outcome:** Entry appears under the category. Completeness percentage increases.

### TS-PROFILE-003: Edit a Profile Entry

- **Objective:** Validate entry update
- **Preconditions:** At least one entry exists
- **Steps:**
  1. Click edit on the entry
  2. Change value to "Test User Updated"
  3. Save
- **Expected Outcome:** Value updates and persists.

### TS-PROFILE-004: Delete a Profile Entry

- **Objective:** Validate entry deletion
- **Preconditions:** At least one entry exists
- **Steps:**
  1. Click delete icon on an entry
  2. Confirm deletion
- **Expected Outcome:** Entry is removed. Completeness percentage updates.

### TS-PROFILE-005: Add a Custom Category

- **Objective:** Validate custom category creation
- **Preconditions:** Profile page is loaded
- **Steps:**
  1. Navigate to `/dashboard/profile`
  2. Open the Facts section menu and click "Add custom category"
  3. Enter name "Hobbies", type an icon (e.g. "heart"), select scope "Personal only"
  4. Save
- **Expected Outcome:** New "Hobbies" category appears in the list with a "Personal" scope badge.

### TS-PROFILE-006: Delete a Category

- **Objective:** Validate category deletion
- **Preconditions:** A custom (non-default) category exists
- **Steps:**
  1. Click delete on the "Hobbies" category
  2. Confirm deletion
- **Expected Outcome:** Category and all its entries are removed.

### TS-PROFILE-007: Profile Completeness Indicator

- **Objective:** Validate completeness ring and messages
- **Preconditions:** Various entry states
- **Steps:**
  1. Navigate to `/dashboard/profile`
  2. Observe the circular progress ring at top
  3. Add entries to empty categories and watch percentage change
- **Expected Outcome:** 
  - 0-20%: "Just getting started — every entry helps AI understand you better"
  - 21-50%: "Nice progress! Your agents are getting to know you"
  - 51-80%: "Looking great — your AI context is getting rich"
  - 81-100%: "Impressive! Your agents have excellent context about who you are"
  - Empty categories shown as clickable links

### TS-PROFILE-008: Agent Instructions — Add

- **Objective:** Validate agent instruction creation
- **Preconditions:** Profile page loaded
- **Steps:**
  1. Navigate to `/dashboard/profile`
  2. Click "Agent Instructions" tab
  3. Click "Add instruction" area
  4. Enter: "Always address me informally"
  5. Set scope to "All agents"
  6. Save
- **Expected Outcome:** Instruction card appears with text and "All" scope badge. Active toggle is on.

### TS-PROFILE-009: Agent Instructions — Toggle Active

- **Objective:** Validate instruction enable/disable
- **Preconditions:** At least one instruction exists
- **Steps:**
  1. Click the active/inactive toggle on an instruction
- **Expected Outcome:** Instruction visual state changes (dimmed if inactive). `is_active` persists after refresh.

### TS-PROFILE-010: Agent Instructions — Delete

- **Objective:** Validate instruction deletion
- **Preconditions:** At least one instruction exists
- **Steps:**
  1. Click delete on an instruction, then confirm "Delete"
- **Expected Outcome:** Instruction is removed from the list.

### TS-PROFILE-011: Export Tab — Generate Profile Text

- **Objective:** Validate profile export generation
- **Preconditions:** User has profile entries and instructions
- **Steps:**
  1. Navigate to `/dashboard/profile`
  2. Click "Export & Share" tab
  3. Select format: "Markdown"
  4. Toggle scope filters
  5. Toggle "Include linked note content"
  6. Click "Copy to clipboard"
- **Expected Outcome:** Live preview updates in real-time. Clipboard contains formatted profile text. The button briefly reads "Copied!".
- **Variations:** Test all formats: Structured Text, Markdown, XML

### TS-PROFILE-012: Profile Suggestions from Notes

- **Objective:** Validate AI-generated profile suggestions
- **Preconditions:** User has 10+ notes with varied content. AI credits available.
- **Steps:**
  1. Navigate to `/dashboard/profile`
  2. Click "Suggest entries from my notes" button
  3. Wait for analysis
- **Expected Outcome:** Suggestion cards appear with proposed entries, each showing category, label, value, confidence, and reason. User can accept (adds entry) or dismiss.

---

## Section 14: Dashboard

### TS-DASH-001: Dashboard Overview Cards

- **Objective:** Validate dashboard data display
- **Preconditions:** User has notes, AI credits, and profile entries
- **Steps:**
  1. Navigate to `/dashboard`
- **Expected Outcome:** Dashboard shows: greeting with display name, role badge, note count card, AI credits card (remaining/total), profile completeness card with mini progress ring.

### TS-DASH-002: Quick Capture from Dashboard

- **Objective:** Validate quick note creation
- **Preconditions:** User is on dashboard
- **Steps:**
  1. Click "New Note" or Quick Capture button on dashboard
- **Expected Outcome:** Navigates to `/dashboard/notes` with a new blank note created and selected.

### TS-DASH-003: Getting Started Checklist

- **Objective:** Validate onboarding checklist
- **Preconditions:** New user with few notes
- **Steps:**
  1. Navigate to `/dashboard`
  2. Observe the getting started checklist
  3. Complete items and observe progress
  4. Click dismiss (X) button
- **Expected Outcome:** Checklist tracks progress. Dismissing sets `menerio-checklist-dismissed` in localStorage. Checklist doesn't reappear.

### TS-DASH-004: Activity Feed

- **Objective:** Validate recent activity display
- **Preconditions:** User has performed actions (created notes, etc.)
- **Steps:**
  1. Navigate to `/dashboard`
  2. Scroll to Activity Feed section
- **Expected Outcome:** Recent activities listed with action type, item, and timestamp.

### TS-DASH-005: Profile Widget on Dashboard

- **Objective:** Validate profile integration card
- **Preconditions:** User has some profile entries
- **Steps:**
  1. Navigate to `/dashboard`
  2. Observe "Profile" card widget
- **Expected Outcome:** Shows completeness %, entry count, active instruction count, "View profile" link. If < 50%, shows CTA: "A richer profile means better AI interactions".

---

## Section 15: AI Features & Credit Tracking

### TS-AI-001: View AI Credits

- **Objective:** Validate credits display
- **Preconditions:** User is signed in with an active allowance period
- **Steps:**
  1. Navigate to `/dashboard/settings?tab=credits` (or Credits section)
  2. Observe credit display
- **Expected Outcome:** Shows credits used / credits granted, remaining credits, period dates, and rollover.

### TS-AI-002: AI Credits Gate — Sufficient Credits

- **Objective:** Validate AI operations succeed with credits
- **Preconditions:** User has remaining credits > 0
- **Steps:**
  1. Open a note
  2. Click "Process with AI"
- **Expected Outcome:** Processing succeeds. Credits balance decreases. Credits display refreshes.

### TS-AI-003: AI Credits Gate — Exhausted Credits

- **Objective:** Validate AI operations blocked when out of credits
- **Preconditions:** User has 0 remaining credits
- **Steps:**
  1. Attempt to process a note with AI
- **Expected Outcome:** A toast says the AI credits for this period are used up and when they reset; a banner reads "No AI credits left this period. AI features are paused until the next reset." Operation does not proceed.

### TS-AI-004: AI Credits Gate — No Credits Plan

- **Objective:** Validate free tier with 0 granted credits
- **Preconditions:** User's allowance period has `tokens_granted = 0`
- **Steps:**
  1. Attempt semantic search or AI processing
- **Expected Outcome:** A toast says the plan has no AI credits for this period.

### TS-AI-005: Note Chat (AI Assistant)

- **Objective:** Validate per-note AI chat
- **Preconditions:** User has AI credits. A note with content is open.
- **Steps:**
  1. Open a note
  2. Open the Chat panel (message icon)
  3. Type a question about the note content
  4. Submit
- **Expected Outcome:** AI responds with context-aware answer based on note content. Response appears in chat panel. Credits deducted.

---

## Section 16: Premium Feature Gating

> **Not currently reachable in the UI.** No feature is gated today. The unused `PremiumGate` component was removed on 2026-09-29 (last version in commit `dc6d5255`, `src/components/subscription/PremiumGate.tsx`). Keep these scenarios for when a feature is gated again.

### TS-PREMIUM-001: Premium Gate — Free User Blocked

- **Objective:** Validate premium features are locked for free users
- **Preconditions:** Signed in as Free User persona
- **Steps:**
  1. Navigate to any premium-gated feature (wrapped in `<PremiumGate>`)
- **Expected Outcome:** Lock icon card displayed: "Premium Feature" with message "This feature requires a premium role. Contact an administrator to request access."

### TS-PREMIUM-002: Premium Gate — Premium User Access

- **Objective:** Validate premium features accessible to premium users
- **Preconditions:** Signed in as Premium User persona
- **Steps:**
  1. Navigate to the same premium-gated feature
- **Expected Outcome:** Feature renders normally without any gate.

---

## Section 17: Settings & Integrations

### TS-SETTINGS-001: Update Profile Info

- **Objective:** Validate profile update in settings
- **Preconditions:** User is signed in
- **Steps:**
  1. Navigate to `/dashboard/settings`
  2. Change display name to "E2E Test User"
  3. Click "Save Name" (no bio field on this tab; bio lives on `/dashboard/profile`)
- **Expected Outcome:** The Display Name field shows the new name after refresh.

### TS-SETTINGS-002: Upload Avatar

- **Objective:** Validate avatar upload
- **Preconditions:** User is signed in
- **Steps:**
  1. Navigate to `/dashboard/settings`
  2. Click the "Picture" tab
  3. Click the avatar to open the file picker
  4. Upload a small JPG, PNG, GIF, or WebP image (max 2MB)
- **Expected Outcome:** Avatar updates immediately. Stored in `avatars` bucket. Visible in sidebar and settings.

### TS-SETTINGS-003: MCP Connection Manager

- **Objective:** Validate MCP setup instructions
- **Preconditions:** User is signed in
- **Steps:**
  1. Navigate to `/dashboard/settings?tab=mcp` (or the sidebar's "Connect AI" link)
  2. Observe MCP configuration instructions
  3. Observe "Tip: Make sure your profile is filled in..." message
- **Expected Outcome:** The MCP Server URL is displayed; keys are made under Settings, API Keys. Copy buttons work. Profile tip banner visible.

### TS-SETTINGS-004: GitHub Sync Settings

- **Objective:** Validate GitHub integration configuration
- **Preconditions:** User is signed in
- **Steps:**
  1. Navigate to `/dashboard/settings`
  2. Go to GitHub Sync section
  3. Enter GitHub token, repo owner, repo name
  4. Save configuration
- **Expected Outcome:** Connection saves. Sync status displays.

### TS-SETTINGS-005: Notification Preferences

- **Objective:** Validate notification settings
- **Preconditions:** User is signed in
- **Steps:**
  1. Navigate to `/dashboard/settings`
  2. Go to the "Alerts" tab
  3. Toggle daily digest, weekly review notifications
  4. Set digest time
  5. Save
- **Expected Outcome:** Preferences persist. Toggles reflect saved state on reload.

### TS-SETTINGS-006: Import / Migrate Data

- **Objective:** Validate data import UI
- **Preconditions:** User is signed in
- **Steps:**
  1. Navigate to `/dashboard/settings`
  2. Go to Import section
  3. Observe import options
- **Expected Outcome:** Import interface loads with supported format options.

### TS-SETTINGS-007: Delete Account

- **Objective:** Validate account deletion flow
- **Preconditions:** User is signed in (use a disposable test account)
- **Steps:**
  1. Navigate to `/dashboard/settings`
  2. Scroll to "Danger Zone" / "Delete Account"
  3. Click delete button
  4. Type confirmation text
  5. Click final confirm
- **Expected Outcome:** Account and all data deleted. User is signed out and redirected to `/`.

---

## Section 18: Admin Dashboard

### TS-ADMIN-001: Access Admin Panel

- **Objective:** Validate admin route protection
- **Preconditions:** Signed in as Admin persona
- **Steps:**
  1. Navigate to `/dashboard/admin`
- **Expected Outcome:** Admin dashboard loads with Overview, Users, AI Credits, Moderation, System and LLM Config tabs.

### TS-ADMIN-002: Admin Route Blocked for Non-Admin

- **Objective:** Validate admin access denied
- **Preconditions:** Signed in as Free or Premium user
- **Steps:**
  1. Navigate to `/dashboard/admin`
- **Expected Outcome:** "Access Denied" message with ShieldAlert icon. User is redirected to `/dashboard`.

### TS-ADMIN-003: View All Users

- **Objective:** Validate user management table
- **Preconditions:** Signed in as Admin
- **Steps:**
  1. Navigate to `/dashboard/admin`
  2. Observe users table
  3. Search for a user by name
- **Expected Outcome:** Table shows all users with display name, short user id, role badge, avatar, and joined date. Search filters results.

### TS-ADMIN-004: Change User Role

- **Objective:** Validate role assignment
- **Preconditions:** Signed in as Admin
- **Steps:**
  1. Navigate to `/dashboard/admin`
  2. Find a test user in the table
  3. Click edit/role dropdown
  4. Change role from "free" to "premium"
  5. Save
- **Expected Outcome:** Role badge updates. User now has premium access on their next session.

### TS-ADMIN-005: Manage AI Credit Settings

- **Objective:** Validate global credit configuration
- **Preconditions:** Signed in as Admin
- **Steps:**
  1. Navigate to `/dashboard/admin`
  2. Go to AI Credits tab
  3. Update credit allocation values
  4. Save
- **Expected Outcome:** Settings persist. New users get updated credit allocations.

### TS-ADMIN-006: View Usage Statistics

- **Objective:** Validate admin analytics
- **Preconditions:** Signed in as Admin
- **Steps:**
  1. Navigate to `/dashboard/admin`
  2. Observe statistics: Total Users, Premium Users, New This Week, Total Tokens Used
- **Expected Outcome:** Stats cards show accurate counts. Charts/trends render if present.

---

## Section 19: Activity & Notifications

### TS-ACTIVITY-001: View Activity Page

- **Objective:** Validate full activity history
- **Preconditions:** User has performed various actions
- **Steps:**
  1. Navigate to `/dashboard/activity`
- **Expected Outcome:** Activity events listed in reverse chronological order with action, item type, and timestamp.

### TS-NOTIFY-001: View Notifications

- **Objective:** Validate notification center
- **Preconditions:** User has unread notifications
- **Steps:**
  1. Click the notification bell icon in the sidebar/header
  2. Observe notification list
- **Expected Outcome:** Notifications shown with title, body, and timestamp. Unread count badge visible.

### TS-NOTIFY-002: Mark Notification as Read

- **Objective:** Validate read state toggle
- **Preconditions:** Unread notifications exist
- **Steps:**
  1. Open notification center
  2. Click on a notification
- **Expected Outcome:** Notification marked as read. Unread count decreases.

### TS-NOTIFY-003: Daily Digest Email

- **Objective:** Validate scheduled daily digest delivery
- **Preconditions:** Notification preferences have `daily_digest_enabled = true` and a digest email/time set
- **Steps:**
  1. Wait for the scheduled run of `daily-digest` (or trigger it manually as admin)
  2. Check the configured inbox
- **Expected Outcome:** Digest email arrives summarizing yesterday's notes, open action items, and overdue contacts.

---

## Section 20: Content Moderation

### TS-MOD-001: Stopword Filter on Note Share

- **Objective:** Validate the first-tier moderation
- **Preconditions:** A stopword with severity `block` exists in `moderation_stopwords` (matching is whole-word)
- **Steps:**
  1. Create a note containing the stopword
  2. Share the note (create a share link)
- **Expected Outcome:** A strike is added and sharing is blocked via `ModerationBlockDialog`.

### TS-MOD-002: AI Moderation Review Queue

- **Objective:** Validate AI-assisted moderation review
- **Preconditions:** A flagged item is queued in `moderation_review_queue`
- **Steps:**
  1. Sign in as Admin
  2. Open the Moderation Panel from the Admin dashboard
  3. Inspect AI category, confidence and reason
  4. Click "Process Queue Now" (or "Re-review" on a finished item)
- **Expected Outcome:** Item status transitions to `reviewed` or `violation`. On a violation, strikes and suspensions update in `user_suspensions`.

### TS-MOD-003: Suspended User Blocked

- **Objective:** Validate suspension enforcement
- **Preconditions:** A test user has `suspended = true`
- **Steps:**
  1. Sign in as that user
  2. Try to share a note
- **Expected Outcome:** Sharing is blocked with a moderation/suspension message. User can still read existing data per policy.

---

## Section 21: Public Pages & Navigation

### TS-PUBLIC-001: Landing Page

- **Objective:** Validate public homepage
- **Preconditions:** Not signed in
- **Steps:**
  1. Navigate to `/`
- **Expected Outcome:** Landing page renders with header, hero section, features, and footer. Sign-in/up CTA links work.

### TS-PUBLIC-002: Features Page

- **Objective:** Validate features page
- **Steps:**
  1. Navigate to `/features`
- **Expected Outcome:** Features page renders with feature descriptions.

### TS-PUBLIC-003: Documentation Page

- **Objective:** Validate docs page
- **Steps:**
  1. Navigate to `/docs`
- **Expected Outcome:** Documentation renders with navigation.

### TS-PUBLIC-004: Legal Pages

- **Objective:** Validate all legal pages render
- **Steps:**
  1. Navigate to `/privacy`
  2. Navigate to `/terms`
  3. Navigate to `/cookies`
- **Expected Outcome:** Each page renders legal content in the shared page layout with proper headings.

### TS-PUBLIC-005: 404 Page

- **Objective:** Validate not-found handling
- **Steps:**
  1. Navigate to `/nonexistent-page`
- **Expected Outcome:** Custom 404 page renders with link back to home.

### TS-PUBLIC-006: Cookie Consent Banner

- **Objective:** Validate cookie consent
- **Preconditions:** First visit (no consent stored)
- **Steps:**
  1. Navigate to `/`
  2. Observe cookie consent banner
  3. Click "Accept all" or "Just the essentials"
- **Expected Outcome:** Banner appears on first visit. Dismisses on action. Does not reappear on subsequent visits.

### TS-PUBLIC-007: Theme Toggle (Light/Dark)

- **Objective:** Validate theme switching
- **Steps:**
  1. Find the theme toggle button (sun/moon icon)
  2. Click to switch between light and dark mode
- **Expected Outcome:** Theme switches immediately. Colors, backgrounds, and contrast update. Preference persists on reload.

---

## Section 22: Sidebar Navigation

### TS-NAV-001: Sidebar Navigation Links

- **Objective:** Validate all sidebar navigation items
- **Preconditions:** Signed in
- **Steps:**
  1. Click each sidebar item in order: Dashboard, Notes, Note Graph, Lexicon, People, World, Groups, Timeline, Collections, Media Library, Review Queue, Weekly Review, My Profile, Settings, Connect AI, Documentation
- **Expected Outcome:** Each click navigates to the correct page. Active item is highlighted.

### TS-NAV-002: Profile Completeness Dot in Sidebar

- **Objective:** Validate the colored status dot
- **Preconditions:** Signed in with profile data
- **Steps:**
  1. Observe the dot next to "My Profile" in sidebar
- **Expected Outcome:** 
  - Red dot if profile completeness < 30%
  - Yellow dot if 30–69%
  - Green dot if 70% or more

---

## Section 24: Wikilinks & Backlinks

### TS-WIKI-001: Create a Wikilink Between Notes

- **Objective:** Validate `[[Note Title]]` autocompletes and creates a `note_connections` row
- **Preconditions:** At least two notes exist with distinct titles
- **Steps:**
  1. Open note A in the editor
  2. Type `[[` and start typing the title of note B
  3. Pick note B from the autocomplete popover
  4. Wait for auto-save
- **Expected Outcome:** A wikilink mark renders inline. A `note_connections` row links A → B. Clicking the wikilink navigates to note B.

### TS-WIKI-002: Backlinks Panel

- **Objective:** Validate Backlinks UI on the target note
- **Preconditions:** TS-WIKI-001 has been performed
- **Steps:**
  1. Open note B
  2. Open the Backlinks panel
- **Expected Outcome:** Note A is listed as an incoming reference with a snippet of the linking paragraph.

### TS-WIKI-003: Renaming a Note Updates Resolved Links

- **Objective:** Validate that wikilinks remain resolvable after a rename
- **Preconditions:** A wikilink `[[Note B]]` exists
- **Steps:**
  1. Rename note B to "Note B Renamed"
  2. Reopen note A
- **Expected Outcome:** The wikilink continues to resolve to the renamed target via the title-based lookup. The Backlinks panel of "Note B Renamed" still shows note A.

### TS-WIKI-004: Wikilink to Non-Existent Note

- **Objective:** Validate the unresolved-link state
- **Steps:**
  1. In a note, type `[[Brand New Topic]]` for a title that does not exist
- **Expected Outcome:** The wikilink renders in an "unresolved" style. Hovering shows "No note found with this title". To create the note, type `[[` and pick "Create: ..." in the autocomplete.

---

## Section 25: Folder Vault & Note Organization

### TS-VAULT-001: Create a Folder

- **Objective:** Validate folder creation in the notes sidebar
- **Preconditions:** Signed in
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Click the "New folder" button in the notes header (or right-click a folder, "New folder here")
  3. Enter folder name "Projects"
- **Expected Outcome:** Folder appears in the tree. Notes can be moved into it.

### TS-VAULT-002: Move Note Between Folders

- **Objective:** Validate `folder_path` updates
- **Preconditions:** A folder and at least one note exist
- **Steps:**
  1. Drag a note onto the folder, or right-click the note and use "Move to" (or "Move to folder" in the bulk action bar)
  2. Pick the target folder
- **Expected Outcome:** Note's `folder_path` updates. The note now appears under that folder in the sidebar tree.

### TS-VAULT-003: Tags & Insights Popover

- **Objective:** Validate metrics popover (counts, recently edited)
- **Preconditions:** User has multiple notes across folders
- **Steps:**
  1. Open the "Tags & Insights" popover (# icon) from the notes sidebar header
- **Expected Outcome:** Popover shows note counts By Type, Topics and People. Numbers update after creating a new note.

---

## Section 26: GitHub / Obsidian Sync

### TS-GH-001: Connect GitHub Repository

- **Objective:** Validate initial GitHub connection setup
- **Preconditions:** User has a GitHub personal access token with repo scope
- **Steps:**
  1. Navigate to `/dashboard/settings` → GitHub Sync
  2. Paste token, owner, repo name, branch
  3. Optional: set vault path (attachment folder is not configurable in the UI; it defaults to `attachments`)
  4. Save
- **Expected Outcome:** Connection row created in `github_connections`. Status panel shows "Connected" with the GitHub username and last sync time. Sync direction selector visible.

### TS-GH-002: Bulk Export to GitHub

- **Objective:** Validate first-time push of all notes
- **Preconditions:** Connection exists; user has notes
- **Steps:**
  1. Open GitHub Sync settings
  2. Click "Export All"
- **Expected Outcome:** Repository is created if missing. Each note appears in the repo as a `.md` file with YAML frontmatter (`id`, `title`, `tags`, `menerio_metadata`). `github_sync_log` rows are created with `synced` status. Toast shows succeeded/failed counts.

### TS-GH-003: Round-Trip — DB Markdown Stays Obsidian-Compatible

- **Objective:** Validate that notes are stored and exported as native Obsidian Markdown (no HTML)
- **Preconditions:** A note with checklists, headings, a wikilink, and an image attachment
- **Steps:**
  1. Open the note, click the source-mode icon
  2. Inspect the raw content
  3. Trigger a single-note GitHub export
  4. Open the file directly in GitHub
- **Expected Outcome:** Both DB content and the exported `.md` file use plain Markdown — no `<p>`, `<img>`, or `<ul>` tags. Wikilinks use `[[Title]]`, image embeds use `![[filename.ext]]`.

### TS-GH-004: Image Insert Writes Wikilink (Phase B)

- **Objective:** Validate that uploads serialize to `![[filename.ext]]`
- **Preconditions:** A note is open in the editor
- **Steps:**
  1. Drag-and-drop a PNG into the editor (or use the toolbar upload)
  2. Wait for the upload to complete
  3. Open source mode
- **Expected Outcome:** The image renders inline using a signed URL. The serialized markdown contains `![[filename.png]]` (no signed URL, no http reference). A `note_attachments` row is created with `source = 'menerio'`.

### TS-GH-005: Editor Resolves `![[filename.ext]]` to Signed URL (Phase A)

- **Objective:** Validate the wikilink → signed-URL resolver in the editor
- **Preconditions:** A note's markdown contains `![[example.png]]` and a matching `note_attachments` row exists
- **Steps:**
  1. Open the note
- **Expected Outcome:** The image renders correctly. The DOM `<img>` carries a `data-attachment-name="example.png"` attribute and a freshly-resolved signed URL `src`. The DB content is unchanged.

### TS-GH-006: Export Pushes Binaries to `attachments/` (Phase C)

- **Objective:** Validate that referenced binaries are committed alongside the note
- **Preconditions:** A note contains `![[diagram.png]]` and the binary exists in the `note-attachments` bucket
- **Steps:**
  1. Trigger a sync of that note (single or bulk)
  2. Open the GitHub repo and inspect `attachments/`
- **Expected Outcome:** `attachments/diagram.png` exists in the repo and matches the original. The `note_attachments.github_sha` and `github_synced_at` fields are populated. Re-running the sync without changes does not re-upload (dedup by SHA).

### TS-GH-007: Legacy Signed URL Normalization

- **Objective:** Validate that legacy signed-URL references are rewritten to wikilinks during export
- **Preconditions:** A note's markdown contains a Supabase storage signed URL for an attachment
- **Steps:**
  1. Sync the note to GitHub
  2. Reload the note in the app
- **Expected Outcome:** The DB content is rewritten to use `![[filename.ext]]`. The export contains the wikilink form. A `note_attachments` row is created if missing.

### TS-GH-008: Pull Imports Binaries from Vault Layouts (Phase D)

- **Objective:** Validate that `github-sync-pull` resolves attachments from common Obsidian layouts
- **Preconditions:** A connected vault contains a note referencing `![[photo.jpg]]` where `photo.jpg` lives in one of: `attachments/`, `_resources/`, `_resources/<NoteName>.resources/`, the same folder as the note, or the vault root
- **Steps:**
  1. Trigger a pull from GitHub Sync settings
- **Expected Outcome:** The note is created/updated in Menerio. The binary is downloaded from GitHub and stored in `note-attachments`. A `note_attachments` row is upserted with `source = 'github_import'` and the matched `github_path` / `github_sha`. The image renders in the editor. The response payload includes `attachments: { resolved, unresolved[], errors[] }`.

### TS-GH-009: Vault Import — Full Bootstrap

- **Objective:** Validate the one-time vault import action
- **Preconditions:** A connected vault with multiple notes and binaries
- **Steps:**
  1. Click "Import from Obsidian"
  2. Click "Scan Repository" to preview
  3. Click "Import N Notes"
- **Expected Outcome:** Notes are inserted with `source_app = 'obsidian'`, `metadata.imported_from = 'obsidian'`, and `metadata.original_path`. Wikilinks are resolved to internal note IDs in a second pass. Unresolved wikilinks and unresolved attachments are surfaced in the response.

### TS-GH-010: Conflict Resolution

- **Objective:** Validate the conflict workflow when both sides changed
- **Preconditions:** A note edited locally and on GitHub since the last sync
- **Steps:**
  1. Trigger a pull
  2. Open the Sync Conflicts panel
  3. Choose "Keep Menerio", "Keep GitHub", or "Keep Both"
- **Expected Outcome:** Conflict appears with `sync_status = 'conflict'`. The chosen resolution updates the note and clears the conflict state.

---

## Section 27: Timeline

### TS-TIMELINE-001: View Timeline

- **Objective:** Validate the timeline page renders chronologically
- **Preconditions:** User has notes, events, and (optionally) people
- **Steps:**
  1. Navigate to `/dashboard/timeline`
- **Expected Outcome:** Moments render grouped by year, newest first. Each card shows the title, date, a status badge, and icons for a source document and verified.

### TS-TIMELINE-002: Add a Timeline Event Manually

- **Objective:** Validate event creation
- **Preconditions:** Timeline page is open
- **Steps:**
  1. Click "Add Moment"
  2. Fill in title, date, importance, and link 1–2 people
  3. Save
- **Expected Outcome:** Event appears at the right position in the timeline. Importance slider value persists. Linked people render as chips.

### TS-TIMELINE-003: Filter Timeline by Person

- **Objective:** Validate per-person filtering
- **Preconditions:** Multiple events with different people exist
- **Steps:**
  1. Pick a person filter
- **Expected Outcome:** Only events linked to that person remain visible.

### TS-TIMELINE-004: AI Event Extraction from Notes

- **Objective:** Validate the `add_moment` Review Queue suggestion made by `process-note`
- **Preconditions:** A note like "Wedding on July 14, 2026 in Lisbon" exists; AI credits available
- **Steps:**
  1. Save / process the note
  2. Open the Review Queue
  3. Accept the `add_moment` suggestion
- **Expected Outcome:** A timeline event with the parsed date is created and appears on `/dashboard/timeline`.

---

## Section 28: Collections

### TS-COLLECTIONS-001: Create a Collection from Template

- **Objective:** Validate template-based collection creation
- **Preconditions:** Signed in
- **Steps:**
  1. Navigate to `/collections/templates`
  2. Pick a template (e.g. "Reading List")
  3. Click "Use This Template", keep or change the name, then click "Create"
- **Expected Outcome:** Collection is created with the template's field schema, a slug, and its agent instructions. Template usage counter increments.

### TS-COLLECTIONS-002: Generate Schema from Description (AI)

- **Objective:** Validate the AI schema generator
- **Preconditions:** AI credits available
- **Steps:**
  1. From `/collections`, choose "✨ Create with AI"
  2. Describe the collection (e.g. "Vinyl records — artist, album, year, genre, condition")
  3. Confirm the suggested schema
- **Expected Outcome:** The proposed schema appears with field types (text, number, select, etc.) and a primary field. Saving creates the collection. Credits are deducted.

### TS-COLLECTIONS-003: Add and Edit Items

- **Objective:** Validate item CRUD with field validation
- **Preconditions:** A collection exists
- **Steps:**
  1. Open the collection
  2. Add an item filling all fields
  3. Edit a number field with a non-numeric value
  4. Edit a URL field with malformed input
- **Expected Outcome:** Valid items save and appear in the table. Invalid values are rejected by the validation trigger with a clear error message. The primary field cannot be empty.

### TS-COLLECTIONS-004: Customize Schema After Creation

- **Objective:** Validate the visible "Customize" entry point
- **Preconditions:** A collection with items exists
- **Steps:**
  1. Open the collection
  2. Click "Customize"
  3. Add a field, change a select option, reorder columns
  4. Save
- **Expected Outcome:** Schema updates without losing existing item data. New field is empty for old rows; old fields are preserved.

### TS-COLLECTIONS-005: Search and Sort Items

- **Objective:** Validate text search + indexable sorting
- **Preconditions:** Multiple items exist
- **Steps:**
  1. Type in the search bar
  2. Sort by an indexable date or number field
- **Expected Outcome:** Search matches the title and text fields, ignoring case, in the browser. Sorting by a column orders the loaded items by that field's value, compared by field type.

---

## Section 29: Capture Integrations (Telegram, Discord, Slack, Connected Apps, MCP)

### TS-CAPTURE-001: Telegram — Pair via 6-Char Code

- **Objective:** Validate Telegram bot pairing
- **Preconditions:** User is signed in
- **Steps:**
  1. Open `/dashboard/settings` → Telegram
  2. Paste the bot token and click "Connect" to get a pairing code
  3. In Telegram, send the pairing code itself as a message to the bot
- **Expected Outcome:** UI flips to "Connected". The user's `telegram_chat_id` is stored.

### TS-CAPTURE-002: Telegram — Capture a Note

- **Objective:** Validate inbound capture
- **Preconditions:** Telegram is paired
- **Steps:**
  1. Send a text message to the bot
- **Expected Outcome:** A note is created with `metadata.source = 'telegram'` (no `source_app`). Bot replies with confirmation.

### TS-CAPTURE-003: Discord — Connect the Bot

- **Objective:** Validate Discord bot pairing
- **Preconditions:** User can send DMs to the Menerio bot
- **Steps:**
  1. Open `/dashboard/settings` → Discord
  2. Paste the Discord bot credentials and click "Save"
  3. Click "Register /capture command"
- **Expected Outcome:** "Connected" state in the UI. Discord interaction signature is verified server-side (Ed25519).

### TS-CAPTURE-004: Discord — `/capture` Creates a Note

- **Objective:** Validate slash-command capture
- **Preconditions:** Discord is paired
- **Steps:**
  1. Run `/capture thought:"My new idea"` in Discord
- **Expected Outcome:** A note is created with `metadata.source = 'discord'`. Discord replies with a confirmation message.

### TS-CAPTURE-005: Slack — Connect and Capture

- **Objective:** Validate the Slack capture flow
- **Preconditions:** Slack workspace allows the configured bot
- **Steps:**
  1. Save the Slack bot token, signing secret and channel ID in `/dashboard/settings` → Slack, and point Slack's Event Subscriptions at the URL shown there after saving (the `ingest-thought` function with `?app=<your connection>`)
  2. Send a message in the configured capture channel
- **Expected Outcome:** Note is created with `metadata.source = 'slack'`.

### TS-CAPTURE-006: Connected App Pushes a Note (`receive-note`)

- **Objective:** Validate that a connected app pushes a note via `receive-note` with its `x-api-key`
- **Preconditions:** An app is connected under `/dashboard/settings` → Apps and its key is at hand
- **Steps:**
  1. `POST /functions/v1/receive-note` with the app's `x-api-key` and a note body
- **Expected Outcome:** A note is created with `source_app` set to the app name and `is_external = true`. Menerio has no email capture: there is no inbox address, forwarding or attachment handling.

### TS-CAPTURE-007: Quick Capture FAB

> **Not currently reachable in the UI.** The "New Note" split button offers only New Note, New Person, New Moment and New Prompt (Querino). The unused `QuickCapture` component was removed on 2026-09-29 (last version in commit `dc6d5255`, `src/components/notes/QuickCapture.tsx`); restore it from there if quick capture is wired back in.

- **Objective:** Validate in-app quick capture
- **Preconditions:** Signed in
- **Steps:**
  1. Click the global "+" / "New" split button
  2. Choose "Quick capture"
  3. Type and submit
- **Expected Outcome:** Note is created via `quick-capture`, optionally auto-processed (entity type, tags, people).

---

## Section 30: AI Chat & Smart Tags

### TS-CHAT-001: Open Global AI Chat (FAB)

- **Objective:** Validate global Chat FAB and shortcut
- **Preconditions:** Signed in; AI credits available
- **Steps:**
  1. Press `Cmd+Shift+K` (or `Ctrl+Shift+K`)
- **Expected Outcome:** The AI Assistant panel opens with the saved conversation for the current page.

### TS-CHAT-002: Chat Follows the Open Note

- **Objective:** Validate that the chat context follows the page
- **Preconditions:** A note is open at `/dashboard/notes/<id>`
- **Steps:**
  1. Open the chat FAB (the header reads "Editing current note")
  2. Ask a question about the open note
  3. Leave the note page and open the chat again
- **Expected Outcome:** The model receives the note as context. Leaving the note page returns to the general conversation. Each context keeps its own conversation.

### TS-CHAT-003: Smart Tags Panel from Processed Note

- **Objective:** Validate that `process-note` populates structured fields
- **Preconditions:** A note has been processed with AI
- **Steps:**
  1. Open the note
  2. Open the Smart Tags / Note Metadata panel
- **Expected Outcome:** Entity type, tags, topics, people, sentiment, and summary are populated from `metadata`.

### TS-CHAT-004: AI Suggestions Discovery Feed

- **Objective:** Validate the `suggest-connections` discovery feed
- **Preconditions:** Multiple processed notes exist
- **Steps:**
  1. Navigate to `/dashboard` (Today's Connections widget)
  2. Open the full Discovery Feed
  3. Dismiss one suggestion, accept another
- **Expected Outcome:** Accepted suggestions create the corresponding connection. Dismissed ones are tracked and not re-suggested.

---

## Section 31: External APIs (Mission Control REST API & MCP)

### TS-API-001: Create a Mission Control API Key

- **Objective:** Validate scoped Bearer key creation
- **Preconditions:** Signed in
- **Steps:**
  1. Navigate to `/dashboard/settings` → API Keys
  2. Create a new key with selected scopes (e.g. `notes`)
  3. Copy the `mnr_…` key once shown
- **Expected Outcome:** A SHA-256 hashed row is stored. The plaintext key is shown only once. The name and scopes are visible.

### TS-API-002: Mission Control API — Create a Note via REST

- **Objective:** Validate `mc-api-notes` POST
- **Preconditions:** A key with the `notes` scope
- **Steps:**
  1. `curl -X POST` to `/functions/v1/mc-api-notes` with `Authorization: Bearer mnr_…` and a JSON body
- **Expected Outcome:** 201 with the created note. Note appears in the user's Notes list.

### TS-API-002b: Mission Control API — Combined Search

- **Objective:** Validate `GET /mc-api-notes/search`
- **Preconditions:** A key with the `notes` scope; at least one indexed note; a mission control mirror note (`source_app = 'godspeed'`) on the same subject
- **Steps:**
  1. `GET /functions/v1/mc-api-notes/search?q=<a phrase that describes the note without using its words>`
  2. Repeat with `&source_app=godspeed`, with `&source_app=native`, and with `&limit=1`
  3. Repeat with an account that has no AI credits left
- **Expected Outcome:** Step 1 returns the note with a `similarity`, a `snippet` of about 300 characters and `mode: "semantic+text"`; the native note is listed before the Mission Control file. Step 2 returns only Mission Control files, only native notes, and exactly one result. Step 3 still answers 200 with `mode: "text_only"` and `similarity: null`. One `mc-api-search:embedding` usage row is recorded for the key's owner per semantic search.

### TS-API-003: Mission Control API — Rate Limit Enforcement

- **Objective:** Validate the 1000/hr limit
- **Preconditions:** A valid API key
- **Steps:**
  1. Send a burst of requests exceeding the threshold
- **Expected Outcome:** Once exceeded, responses return 429 with `Retry-After`.

### TS-API-004: Mission Control API — Sync Status Endpoint

- **Objective:** Validate `/sync-status` for spoke apps
- **Preconditions:** A valid key
- **Steps:**
  1. `GET /functions/v1/mc-api-notes/sync-status`
- **Expected Outcome:** Response includes `note_count` and `last_modified` for the calling user.

### TS-API-005: MCP — Connect a Client with an API Key

- **Objective:** Validate connecting an MCP client to `menerio-mcp`
- **Preconditions:** Signed in
- **Steps:**
  1. Open `/dashboard/settings` → MCP
  2. Make a key under API Keys and copy the MCP Server URL
  3. Configure the MCP client (e.g. Claude Desktop) with URL + key
- **Expected Outcome:** MCP client lists Menerio tools (read notes, search, write notes…). Tool calls succeed and are limited to the key owner's data and the key's scopes. Older personal MCP tokens can still be revoked there, but new ones cannot be made.

### TS-API-005b: MCP — File a Note in a Folder

- **Objective:** Validate `list_note_folders`, `capture_note` filing and wikilinks
- **Preconditions:** An MCP client connected with a key that has the `notes` scope; a folder `Health` and a note titled `Cholesterol` exist
- **Steps:**
  1. Call `list_note_folders`
  2. Call `capture_note` with `content` containing `[[Cholesterol]]`, `title: "Blood test"`, `folder_path: "health"`, `tags: ["Labs"]`
  3. Call `capture_note` with `folder_path: "godspeed/rules"`
  4. Open the new note in the app
- **Expected Outcome:** Step 1 lists `Health` with its note count and the top-level count, without the `godspeed` tree (it appears with `include_godspeed: true`). Step 2 answers with the note id, `Title: Blood test`, `Folder: Health` (the existing casing), the merged tags, the resolved wikilink and up to five related existing notes. Step 3 is refused and saves nothing. Step 4 shows the note in `Health` with `Cholesterol` under outgoing links, and `Blood test` under the backlinks of `Cholesterol`.

### TS-API-005c: MCP — Mission Control Files Rank Below Own Notes

- **Objective:** Validate Mission Control demotion, labelling and the `source` filter
- **Preconditions:** A native note and a mission control mirror note that both match a query
- **Steps:**
  1. Call `search_notes` with the query
  2. Repeat with `source: "native"` and with `source: "godspeed"`
- **Expected Outcome:** Step 1 lists the native note first; the Mission Control result carries `Source: [godspeed file: <path>]`. Step 2 returns only native notes, then only Mission Control files.

### TS-API-006: App Integrations Mission Control (UI)

- **Objective:** Validate the integrations catalog
- **Preconditions:** Signed in
- **Steps:**
  1. Navigate to `/dashboard/settings` → App Integrations
- **Expected Outcome:** Catalog renders. Only Querino is shown as an active integration. Connect/disconnect actions update the per-user state.

---

## Section 32: Cleanup — Delete Test Data

### TS-CLEANUP-001: Delete All Test Notes

- **Objective:** Remove test notes
- **Steps:**
  1. Navigate to `/dashboard/notes`
  2. Delete all notes created during testing (trash then permanently delete)
- **Expected Outcome:** No test notes remain.

### TS-CLEANUP-002: Delete All Test Contacts

- **Objective:** Remove test contacts
- **Steps:**
  1. Navigate to `/dashboard/people`
  2. Delete all contacts created during testing
- **Expected Outcome:** No test contacts remain.

### TS-CLEANUP-003: Delete Test Profile Data

- **Objective:** Remove test profile entries and instructions
- **Steps:**
  1. Navigate to `/dashboard/profile`
  2. Delete all custom entries, custom categories, and agent instructions created during testing
- **Expected Outcome:** Profile reverts to default/empty state.

### TS-CLEANUP-004: Delete Test User Accounts

- **Objective:** Remove test personas
- **Steps:**
  1. Sign in as each test persona
  2. Navigate to Settings → Delete Account
  3. Confirm deletion
  4. Alternatively: delete via Supabase Dashboard → Authentication → Users
- **Expected Outcome:** All three test accounts are deleted. No test data remains.

---

## Expected Test Data Summary

| Entity | Created In | Name / Description | Persona |
|--------|-----------|-------------------|---------|
| User | TS-AUTH-001 | Free test account | Free |
| User | Setup | Premium test account | Premium |
| User | Setup | Admin test account | Admin |
| Note | TS-NOTES-001 | "E2E Test Note" | Free |
| Note | TS-NOTES-002 | "E2E Test Note — Updated" | Free |
| Shared Note | TS-SHARE-001 | Public link for test note | Free |
| Contact | TS-PEOPLE-001 | "Jane Doe" — jane@example.com | Free |
| Profile Entry | TS-PROFILE-002 | "Full Name" = "Test User" | Free |
| Profile Category | TS-PROFILE-005 | "Hobbies" (custom) | Free |
| Agent Instruction | TS-PROFILE-008 | "Always address me informally" | Free |
| Weekly Review | TS-REVIEW-001 | Generated review for current week | Premium |
| Wikilink | TS-WIKI-001 | A → B reference | Free |
| Folder | TS-VAULT-001 | "Projects" | Free |
| GitHub Connection | TS-GH-001 | Test repo configured | Free |
| Timeline Moment | TS-TIMELINE-002 | Manual test moment | Free |
| Collection | TS-COLLECTIONS-001 | Reading List collection from template | Free |
| Telegram Pairing | TS-CAPTURE-001 | Bot paired to test account | Free |
| Mission Control API Key | TS-API-001 | `mnr_…` key with the `notes` scope | Free |
