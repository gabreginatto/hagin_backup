# UI Design & Implementation Plan: "The Persistent Player"

## 1. Executive Summary
**Objective**: Resolve user confusion caused by "fat" inline audio players cluttering the chat history.
**Strategy**: Decouple "Discovery" (chat) from "Playback" (listening).
**Core Concept**: 
1.  **Results** are displayed as a compact, horizontal carousel (or grid) within the chat stream.
2.  **Playback** is handled by a single **Global Persistent Player** anchored at the bottom of the viewport, just above the text input. This allows users to read and chat while listening seamlessly.

---

## 2. Visual Layout Specifications

### A. The Global Player (New Component)
*   **Position**: Fixed position, z-index 50.
*   **Location**: Anchored to the bottom of the screen, sitting *immediately on top* of the `SearchInput` container.
*   **Dimensions**:
    *   Width: 100% (or max-width matching the main container).
    *   Height: ~56px.
*   **Appearance**:
    *   Background: Glassmorphism (`rgba(30, 30, 30, 0.95)` with backdrop blur).
    *   Border-top: 1px solid `rgba(255,255,255,0.1)`.
    *   Shadow: `0 -4px 20px rgba(0,0,0,0.3)`.
*   **Content Layout (Flex Row)**:
    1.  **Left**: Play/Pause Icon (24px) + "Now Playing" Text (Truncated Filename) + Time (current / total).
    2.  **Center**: A wide, sleek waveform visualizer (using the CSS animation we discussed).
    3.  **Right**: Playback Speed (1x) + Close 'X' button.

### B. The Search Results (Modified `ResultList`)
*   **Current State Refactor**: Stop rendering big list cards vertical stack.
*   **New Layout**: **Horizontal Scroll Container** (Carousel).
*   **Card Design**:
    *   Shape: Compact "Cassette" or "Ticket" style.
    *   Dimensions: ~160px wide x 100px tall. No flexible width.
    *   Content:
        *   Top: Series Name / Badge.
        *   Middle: Excerpt Text (3 lines, clamped).
        *   Bottom: "Play" action overlay on hover.
*   **Interaction**: Clicking a card **does not expand it**. Instead, it **injects** that track into the **Global Player** and auto-plays.

### C. The Chat Stream
*   Remains vertical.
*   Because result cards are now compact/horizontal, the user can see:
    1.  Their Question.
    2.  The AI Answer.
    3.  The *Choices* of audio clips.
    ...all in a single viewport screen without scrolling.

### D. The AI Summaries ("Detail Tray" Pattern)
*   **User Requirement**: Users still need to read AI summaries, which requires text expansion.
*   **Challenge**: Expanding a card inside a horizontal scroll view creates jagged alignment and layout shifting issues.
*   **Solution**: Use a **Master-Detail (Tray)** approach.
    *   **The Cards (Master)**: Keep the cassette cards uniform and compact. Add a small "Info" or "script" icon button to each.
    *   **The Tray (Detail)**: Place a collapsible container *immediately below* the horizontal scroll area.
*   **Behavior**:
    1.  User clicks the "Info" icon on "Card B".
    2.  The "Tray" slides down below the visible row of cards.
    3.  The Tray displays the full AI Summary for "Card B".
    4.  Selecting "Card C" updates the Tray content in place.
    5.  This preserves the clean horizontal layout while allowing unlimited vertical space for reading text.

---

## 3. Detailed Implementation Steps (For the Coder AI)

### Step 1: Create `GlobalAudioPlayer.tsx`
*   **File**: `src/components/GlobalAudioPlayer.tsx`
*   **State**: Needs to consume `useAudio` context.
*   **Logic**:
    *   Only render if `currentPlayingId` is not null.
    *   Use the "Sleek" design: `[Play] [Waveform] [Speed] [Close]`.
    *   Example pseudo-JSX:
        ```tsx
        if (!currentPlayingId) return null;
        return (
          <div className="fixed bottom-[80px] left-0 right-0 h-14 bg-gray-900 border-t border-gray-800 flex items-center px-4 z-40 backdrop-blur-md">
             <PlayPauseBtn />
             <div className="flex-1 mx-4 h-full relative group">
                {/* Visualizer bars here */}
                {/* Hidden range input overlay for seeking */}
             </div>
             <SpeedBtn />
             <CloseBtn onClick={stop} />
          </div>
        )
        ```

### Step 2: Refactor `App.tsx` Layout
*   **Goal**: Make room for the player.
*   **Action**: Insert `<GlobalAudioPlayer />` **outside** the main scroll area but inside the main provider.
*   **Positioning**: Ensure the `SearchInput` (which is usually fixed bottom) accounts for the player's presence, or stack the player *above* the input bar using a flex column layout for the footer area.
    *   *Recommendation*: Wrap the Input and Player in a `fixed bottom-0` container.
        ```tsx
        <div className="fixed bottom-0 w-full z-50">
           <GlobalAudioPlayer /> {/* Conditional render */}
           <SearchInput />       {/* Always visible */}
        </div>
        ```
    *   Add padding to the bottom of the `conversation-thread` so text doesn't hide behind the new taller footer.

### Step 3: Refactor `ResultList.tsx` to "Carousel + Tray" Mode
*   **Goal**: Change vertical stack to horizontal scroll, and add a summary detail panel below it.
*   **Grid CSS Change**:
    ```css
    .results-grid {
       display: flex;
       flex-direction: row;
       overflow-x: auto;
       gap: 12px;
       padding-bottom: 12px; 
       scroll-snap-type: x mandatory;
       /* Hide scrollbar for cleaner look if desired */
    }
    .result-card {
       min-width: 200px; /* Fixed compact width */
       height: auto;
       scroll-snap-align: start;
       flex-shrink: 0;
    }
    ```
*   **Tray Implementation**:
    *   Add state: `const [selectedSummaryId, setSelectedSummaryId] = useState<string | null>(null)`
    *   **Render**:
        ```tsx
        <div className="result-list-container">
           {/* 1. The Carousel */}
           <div className="results-grid">
              {results.map(r => (
                 <ResultCard 
                    onPlay={() => play(r)} 
                    onInfo={() => setSelectedSummaryId(r.id === selectedSummaryId ? null : r.id)}
                 />
              ))}
           </div>

           {/* 2. The Tray (Rendered ONLY if selectedSummaryId is present) */}
           {selectedSummaryId && (
              <div className="summary-tray animate-slide-down">
                 <div className="tray-header">
                    <span>AI Summary</span>
                    <button onClick={() => setSelectedSummaryId(null)}>Close</button>
                 </div>
                 <p>{summaries[selectedSummaryId]}</p>
              </div>
           )}
        </div>
        ```

### Step 4: Clean Up
*   Remove the old "AdvancedAudioPlayer" inline code from `ResultList`.
*   Remove the old "expand in place" CSS logic (`.expanded` classes on cards).
*   Ensure the `summary-tray` has a distinct background (e.g., slightly lighter than page bg) so it feels connected to the row.

---

## 4. Visual Cues for the Developer
*   **"Cassette" Cards**: Think of Spotify's "Recently Played" horizontal rows. Small, clickable rectangles.
*   **"Toast" Player**: Think of the mini-player in YouTube Mobile or Spotify Mobile. It floats above the navigation/input bar.
*   **Animations**:
    *   Player Slide Up: `transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)`.
    *   Visualizer: Use 12-20 CSS bars with `animation-delay` offsets for a "living" wave ease.

## 5. Files to Edit
1.  `src/components/GlobalAudioPlayer.tsx` (New)
2.  `src/App.tsx` (Add GlobalPlayer, adjust footer layout)
3.  `src/components/ResultList.tsx` (Change generic grid to horizontal flex carousel)
4.  `src/components/ResultList.css` ( styling for carousel)
5.  `src/index.css` (ensure padding-bottom on main container allows for scroll)

