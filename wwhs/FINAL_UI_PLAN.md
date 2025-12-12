# Final Experience Design & Implementation Plan

## 1. Executive Summary
This document outlines the final polish required to upgrade the UI to a premium, app-native chat experience.
**Key Directives**:
1.  **Purist Chat UI**: Remove "website-like" artifacts (floating history chips, source counters) to focus purely on the conversation.
2.  **Docked Player Integration**: The audio player must likely a native part of the interface (docked to the input bar), not a floating toast.
3.   **Ergonomic Cards**: Result cards must be larger and easier to interact with, fixing "cramped" touch targets.

---

## 2. Component Specifications

### A. The "Footer Stack" (Layout Architecture)
Instead of floating elements, we will implement a **Structural Footer** that stacks elements vertically at the bottom of the viewport.

**Visual Model**:
```text
Screen Bottom
|
+-------------------------------------------------------+
|  [ GLOBAL PLAYER DOCK ] (Visible only when playing)   |
|  [||]  [Waveform.......]  Title        [1x] [X]       |  <-- Height: 56px, Full Width
+-------------------------------------------------------+
|  [ INPUT BAR CONTAINER ]                              |
|  ( Input Field ............................ [Send] )  |  <-- Height: Auto (~80px)
+-------------------------------------------------------+
|  [ Safe Area Bottom ]                                 |
+-------------------------------------------------------+
```

### B. Global Audio Player (Refined)
*   **Removal**: Remove the Album Art placeholder icon entirely. (It's a voice note, not a song).
*   **Docking**: content should sit **flush** against the Input Bar.
    *   Remove `margin-bottom` or "floating" borders.
    *   Design: Full-width rectangle.
    *   Background: Matches the Input Bar background or slightly darker (`bg-zinc-900`).
    *   Border: Top border only (`border-t border-white/10`).
*   **Layout**:
    *   **Left**: Play/Pause Button (Simple, clean icon).
    *   **Center**: Waveform Visualizer (taking maximum width).
    *   **Right**:
        *   Playback Rate (e.g., "1.0x").
    *   **Far Right**: Close Button (X).
*   **Mobile Note**: The title text can be small, placed above the waveform or integrated into the center if space permits. Prioritize the Visualizer.

### C. Chat Interface Cleanup
*   **Remove "Blue Chips"**: Delete the "Recent Queries" or suggestions pills that appear above the input bar. The chat input area should be clean.
*   **Remove "Source Counter"**: Delete the `20 sources` pill button inside the AI chat bubble. It creates visual noise.
*   **Clean History**: The chat view should only show the Conversation Thread and the Input Bar.

### D. Result Cards (Ergonomic Update)
*   **Problem**: Current cards are too cramped; buttons are hard to press.
*   **Solution**: "Action Row" Layout.
*   **Dimensions**: Increase height to ~140px. Width ~240px.
*   **Internal Layout** (Flex Column):
    1.  **Content Body (Click to Play)**:
        *   Top: Series Tag (Small, uppercase).
        *   Middle: Excerpt Text (Line clamp 3).
    2.  **Action Footer (Dedicated Row)**:
        *   Height: 40px (min).
        *   **Left**: "Play" Label or Icon (Primary Action).
        *   **Right**:
            *   **Info Button**: Large 40x40px touch target.
            *   **Heart Button**: Large 40x40px touch target.
            *   *Spacing*: add gap between icons to prevent miss-clicks.

---

## 3. Implementation Instructions (For Developer)

### Step 1: Cleanup (`App.tsx` & `SearchInput.tsx`)
1.  **Remove Chips**: Locate the `<div className="flex gap-2 ...">` rendering the `queryHistory` or similar suggestions in `SearchInput.tsx` (or `App.tsx`) and **delete it**.
2.  **Remove Source Pill**: In `App.tsx`, delete the `<button className="sources-toggle">` block inside the AI message rendering.

### Step 2: Build the "Docked" Player (`GlobalAudioPlayer.tsx`)
*   **Styling**:
    ```tsx
    // The Container
    <div className="w-full bg-zinc-900 border-t border-white/10 flex items-center px-4 h-14">
       {/* No Album Art */}
       
       <PlayButton />
       
       {/* Max width visualizer */}
       <div className="flex-1 px-4 h-full flex items-center">
          <Waveform /> 
       </div>
       
       <div className="flex items-center gap-4">
          <SpeedButton />
          <CloseButton />
       </div>
    </div>
    ```
*   **Integration**: In the `App.tsx` return JSX, place `<GlobalAudioPlayer />` *immediately before* `<SearchInput />` inside a wrapper div fixed at the bottom.
    ```tsx
    <div className="fixed bottom-0 left-0 right-0 z-50 flex flex-col bg-black">
       {/* Player sits on top of input */}
       <GlobalAudioPlayer />
       {/* Input sits at bottom */}
       <div className="pb-safe-area bg-black">
          <SearchInput />
       </div>
    </div>
    ```

### Step 3: Refactor Result Cards (`ResultList.tsx` + css)
*   **Update CSS Grid**:
    ```css
    .result-card {
       min-width: 240px; /* Wider */
       padding: 12px;
       display: flex;
       flex-direction: column;
       gap: 8px;
    }
    ```
*   **Update Card JSX**:
    ```tsx
    <div className="result-card ...">
       {/* Top Click Area: Play */}
       <div className="flex-1 cursor-pointer" onClick={play}>
          <div className="series-badge">{result.series}</div>
          <p className="excerpt">{result.text}</p>
       </div>

       {/* Bottom Action Row */}
       <div className="card-actions flex items-center justify-between border-t border-white/5 pt-2 mt-1">
           <span className="text-xs text-blue-400 font-medium">▶ Play Clip</span>
           
           <div className="flex items-center gap-1">
              <button className="icon-btn large-target" onClick={toggleInfo}>
                 <InfoIcon />
              </button>
              <button className="icon-btn large-target" onClick={toggleLike}>
                 <HeartIcon />
              </button>
           </div>
       </div>
    </div>
    ```

### Step 4: Summary Tray Integration
*   Ensure the "Info Button" in the new Action Row triggers the **Summary Tray** (as defined in the previous plan section D) to slide down below the carousel.

