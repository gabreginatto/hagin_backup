# Plan: Infinite Scroll & Firebase Architecture

## Part 1: Front-End Polish (Infinite Scroll)

### Objective
Remove the "Load More" pill button and automatically load more results as the user scrolls the horizontal carousel.

### Implementation Logic
1.  **Modify `ResultList.tsx`**:
    *   Remove the `button.show-more-btn`.
    *   Add a "Sentinel" element (invisible div) at the end of the `.results-carousel` list.
    *   Use the `IntersectionObserver` API to detect when this sentinel enters the viewport.
    *   **Callback**: When visible, `setVisibleCount(prev => prev + 10)`.
    *   **Constraint**: Ensure we stop observing when `visibleResults.length === results.length`.

### Code Snippet (Concept)
```tsx
const observerTarget = useRef(null);

useEffect(() => {
  const observer = new IntersectionObserver(
    entries => {
      if (entries[0].isIntersecting && hasMore) {
        setVisibleCount(prev => prev + 10);
      }
    },
    { threshold: 0.5, root: carouselRef.current }
  );
  
  if (observerTarget.current) observer.observe(observerTarget.current);
  return () => observer.disconnect();
}, [hasMore]);

// Render
<div className="results-carousel" ref={carouselRef}>
   {mappedResults}
   {hasMore && <div ref={observerTarget} className="w-4 h-full flex-shrink-0" />}
</div>
```

---

## Part 2: Firebase Architecture (Auth & Favorites)

### Objective
Authenticate users via Google and persist their favorite snippets to the cloud, accessible across devices.

### 1. Architecture Overview
We will replace the local `useFavorites` hook with a robust solution that toggles between `localStorage` (Guest) and `Firestore` (User).

*   **Frontend**: React + Firebase SDK.
*   **Backend**: Firebase (Auth + Firestore).
*   **Collections**:
    *   `users/{userId}/favorites/{favoriteId}`: Stores the snippets.

### 2. User User Interface ("User Tab")
*   **Access**: A new icon in the top header (User Avatar or "Profile" Icon).
*   **Simple Page/Modal**:
    *   **State: Signed Out**:
        *   Heading: "Save your favorites forever."
        *   Button: "Sign in with Google" (Standard Google branding).
    *   **State: Signed In**:
        *   Avatar + Email display.
        *   Stat: "X Saved Favorites".
        *   Button: "Sign Out".

### 3. Data Schema (Firestore)
**Path**: `users/{uid}/favorites/{favoriteId}`
*   **`favoriteId`**: Composite key `${file}_${start_seconds}` (to ensure uniqueness).
*   **Fields**:
    *   `text` (string): The quote text.
    *   `file` (string): MP3 filename.
    *   `start_seconds` (number): Start time.
    *   `series` (string): Series name.
    *   `addedAt` (timestamp): Sort order.

### 4. Implementation Steps (For Developer)

#### Phase A: Setup
1.  **Dependency**: `npm install firebase`.
2.  **Config**: Create `src/firebase.ts` with API keys (Needs to be provided by User or Placeholder).
3.  **Auth Context**: Create `AuthProvider` to expose `user`, `login`, `logout`.

#### Phase B: Favorites Logic Refactor (`useFavorites.ts`)
This hook is the "Brain" of the operation.
*   **Logic**:
    *   **Effect**: Watch `user` state.
    *   **If User is NULL**: Read/Write from `localStorage.getItem('favorites')`.
    *   **If User is LOGGED IN**:
        *   On Mount: Listen to `collection(db, 'users', user.uid, 'favorites')` via `onSnapshot` (Realtime).
        *   On Add: `setDoc()` to Firestore.
        *   On Remove: `deleteDoc()` from Firestore.

#### Phase C: UI Components
1.  **Header Update**: Add User Icon next to the existing Favorites Heart.
2.  **Profile Component**: Create `UserProfile.tsx` (The "Simple Tab").
    *   Use Firebase `signInWithPopup(auth, googleProvider)`.

---

## 5. Visual Instructions for Profile UI
*   **Minimalist Design**: Center aligned.
*   **Dark Mode**: Dark grey background card.
*   **Google Button**: White button, Google 'G' logo, black text "Sign in with Google".
*   **Typography**: Inter font, clean and bold.
