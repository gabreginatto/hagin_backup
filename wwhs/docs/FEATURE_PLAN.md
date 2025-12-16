# Feature Implementation Plan: Enhanced Search & Favorites

 this plan addresses three specific requests:
1.  **Recent Searches**: Increase history from 3 to 15 items.
2.  **Search Prioritization**: Boost results for "Kenneth E Hagin".
3.  **Favorites Cards**: Redesign to be expandable with AI summaries.

---

## 1. Increase Recent Search History

**Goal**: Display up to 15 recent searches on the start screen.

### Implementation Steps:
1.  **Modify Hook**: `frontend/src/hooks/useRecentQueries.ts`
    *   Change `MAX_QUERIES` constant from `3` to `15`.
    *   Ensure the `saveQuery` functions correctly handles the larger array (it uses `slice`, so it's safe).

2.  **Check UI Layout**: `frontend/src/App.tsx`
    *   The `welcome-hints` container currently renders buttons.
    *   With 15 items, it might cluster. Ensure styles in `App.css` (or wherever `welcome-hints` is defined) allow for wrapping (`flex-wrap: wrap`) so it doesn't break the layout.

---

## 2. Prioritize "Kenneth E Hagin" in Vector Search

**Goal**: Boost search ranking for files containing "Kenneth E Hagin" (or "Hagin") in their filename.

### Implementation Steps:
1.  **Modify Backend Search**: `backend/app/core.py`
    *   Locate the `search` method in the `VectorStore` class.
    *   After computing dot product scores (`scores = np.dot(...)`) and *before* validiting top-k indices (`argsort`), apply a boosting factor.
    *   **Logic**:
        ```python
        # Boost Kenneth E Hagin contents by 20%
        # Assumes self.filenames is available as a numpy array or list
        is_hagin = np.char.find(np.char.lower(self.filenames), "hagin") != -1
        scores[is_hagin] *= 1.2
        ```
    *   This ensures Hagin's content naturally floats to the top if relevant, without hard filtering others.

---

## 3. The Wisdom Archive UI (Favorites Redesign)

**Concept**: "The Digital Library". Moving away from a flat "list of saved items" to a premium, curated collection of wisdom.

**Design Philosophy**:
*   **Two Distinct Types**: Differentiate clearly between "Raw Audio Excerpts" (Blue) and "Synthesized Answers" (Purple).
*   **High Density, Low Noise**: The collapsed state should be scannable (like a playlist). The expanded state should be readable (like a book).
*   **Tactile Feel**: Use subtle borders, glassmorphism, and smooth physics-based animations to make the cards feel like physical objects.

### A. The "Excerpt Ticket" (Audio Clips)
*Designed for quick access to specific teaching moments.*

#### 1. Collapsed State (The "Spine")
*   **Dimensions**: Full width, fixed height `64px`.
*   **Visual Style**:
    *   **Background**: Deep Charcoal Glass (`rgba(22, 22, 24, 0.7)` with `backdrop-filter: blur(20px)`).
    *   **Border**: 1px solid `rgba(255, 255, 255, 0.06)`.
    *   **Accent**: A **Cyan/Blue** vertical pill (`width: 4px`, `height: 24px`, `rounded`) on the far left.
*   **Layout (Flex Row)**:
    *   **Left**: The Accent Pill + A tiny "Waveform" icon (opacity 0.5).
    *   **Middle (Text)**:
        *   **Primary**: Series Title in **White** (e.g., "REDEEMED FROM POVERTY"). Font: 14px, weight 600, tracking wide.
        *   **Secondary**: Truncated text preview in **Gray** (e.g., "You see, the moment you realize..."). Font: 13px.
    *   **Right**: A minimalist "Chevron Down" icon.

#### 2. Expanded State (The "Revelation")
*   **Transition**: The "Spine" stays fixed, the content drawer **slides down** from behind it.
*   **Internal Layout**:
    *   **Top Metadata**:
        *   **#Hashtag**: A small pill badge (e.g., `#HEALING`) in **Cyan/Black** (`bg-cyan-500 text-black`).
        *   **Time**: "Starts at 14:20" (Monospaced font).
    *   **The Content**:
        *   **AI Summary**: Displayed in a slightly lighter gray block. "Here, Hagin argues that faith is a law..."
    *   **The Controls (Bottom Row)**:
        *   **Play Button**: A large, satisfying button. Gradient Background (`var(--accent-gradient)`). Text: "▶ Play Excerpt".
        *   **Remove**: A simple iconic button (Trash can) aligned right, low contrast until hovered.

---

### B. The "Deep Dive Card" (Saved Answers)
*Designed for reading complex theological explanations.*

#### 1. Collapsed State
*   **Visual Style**: Same structure as the Excerpt Ticket, but the **Accent is Purple**.
*   **Layout**:
    *   **Icon**: A "Sparkles" or "Brain" icon (Purple).
    *   **Primary Text**: The **User's Question** (e.g., "Why does God allow suffering?").
    *   **Secondary Text**: "Deep Dive • 4 Audio Sources".

#### 2. Expanded State
*   **Content Area**:
    *   Renders the **Full Markdown Answer**.
    *   **Citations**: The `[1]`, `[2]` links are rendered as **Bright Citations**.
*   **Interaction**:
    *   Clicking a `[1]` citation **does not** close the card. It instantly loads that audio into the **Global Player** (docked at the bottom) so the user can listen *while* reading the answer.

---

### C. Implementation Strategy
1.  **Refactor `FavoriteCard`**: Create two sub-components: `ExcerptCard` and `AnswerCard`.
2.  **CSS Variable System**: Define `card-bg`, `card-border`, `accent-audio`, `accent-answer` locally to ensure consistency.
3.  **Animation**: Use specific CSS transitions: `transition: max-height 0.4s cubic-bezier(0.32, 0.72, 0, 1);` for a springy "opening" feel.

## 4. Favorite Deep Dive Answers

**Goal**: Allow users to save entire "Deep Dive" answers (expanded topics) to their favorites. These answers must retain their source citations (hyperlinks) which play the corresponding audio clips.

### Design Specification
*   **Visual Representation**: A distinct card type in the Favorites list.
    *   **Badge**: "DEEP DIVE" (Purple/Indigo accent).
    *   **Title**: The query that generated the answer (e.g., "Why do Christians suffer?").
    *   **Preview**: First 2 lines of the answer.
*   **Expanded State**:
    *   Displays the **Full Markdown Answer**.
    *   **Interactive Citations**: The `[1]`, `[2]` buttons must trigger the audio player, just like in the main chat.

### Implementation Steps:
1.  **Update Data Model**: `frontend/src/utils/favorites.ts`
    *   Extend `FavoriteItem` to support a new type.
    *   Current: `FavoriteItem` implies a single audio clip.
    *   New:
        ```typescript
        type FavoriteType = 'excerpt' | 'answer';

        interface FavoriteItem {
            id: string;
            type: FavoriteType; // New field
            title?: string; // Query for answers, Series for excerpts
            content: string; // Text content
            // ... fields specific to excerpts (file, start_time) ...
            // ... fields specific to answers (related_results) ...
            metadata?: {
                file?: string;
                start_seconds?: number;
                related_results?: SearchResult[]; // Crucial for citations
            }
        }
        ```
    *   *Note*: To avoid breaking existing local storage, we will treat missing `type` as `'excerpt'`.

2.  **UI Update (Chat Bubble)**: `frontend/src/App.tsx` (AI Bubble)
    *   Add a "Save Answer" (Heart icon) button to the top-right of Deep Dive answers.
    *   On click, save the `answer`, `query`, and the `results` array (context) to favorites.

3.  **UI Update (Favorites Section)**: `frontend/src/components/FavoritesSection.tsx`
    *   **Card Factory**: Render different card layouts based on `item.type`.
    *   **Answer Card**:
        *   Uses `AnswerText` component to render the content.
        *   Passes `item.metadata.related_results` to `AnswerText` so citations `[1]` work.
        *   Handles `onSourceClick` by invoking the global player.

4.  **Refactor**: Safe migration of existing favorites (add type='excerpt' validation).
