# Audio Player UI Refactor Plan

## Objective
Refactor the audio player within the `ResultList` component (`ResultList.tsx`) and its associated styles (`ResultList.css`) to address user feedback: "too fat", "visualizer too tiny", and removing "useless" controls. The goal is a sleek, modern "Voice Note" style player (similar to iMessage/WhatsApp) that integrates seamlessly into the details card.

## Design Specification
1.  **Layout**: Horizontal, single-row layout.
    -   Alignment: `[Play/Pause] [Waveform Visualizer] [Timer] [Speed]`.
    -   Height: Compact (approx 48px total height).
2.  **Visualizer**:
    -   Make it the central hero element.
    -   Increase bar height and width significantly.
    -   Dynamic animation indicating "liveness".
3.  **Controls**:
    -   **Play/Pause**: Simple icon on the left.
    -   **Speed**: Simple text button on the right (e.g., "1x").
    -   **Remove**: "Skip" buttons (+10s/-10s) to reduce clutter ("useless controls").
    -   **Remove**: Any explicit "X" or close buttons if present (rely on card collapse).

## Implementation Steps

### 1. Refactor `frontend/src/components/ResultList.tsx`
Locate the `ResultCard` component and the `.audio-player` section within it.

*   **Remove** the current multi-row structure inside `.audio-player`.
*   **Remove** the `<button className="skip-button">` elements.
*   **Update JSX Structure**:
    ```tsx
    <div className="audio-player-sleek">
      {/* 1. Play/Pause Button */}
      <button className="sleek-play-btn" onClick={handlePlay}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>

      {/* 2. Enhanced Visualizer (Flex Grow) */}
      <div className={`sleek-visualizer ${playing ? 'active' : ''}`}>
        {/* Create ~10-15 bars with random heights for a natural waveform look */}
        <div className="bar" style={{ height: '40%' }}></div>
        <div className="bar" style={{ height: '70%' }}></div>
        <div className="bar" style={{ height: '50%' }}></div>
        {/* ... more bars */}
      </div>

      {/* 3. Meta Controls (Right aligned) */}
      <div className="sleek-controls">
         <span className="sleek-time">{formatTime(result.start_seconds)}</span>
         <button className="sleek-speed-btn" onClick={handleSpeed}>
           {currentSpeed}x
         </button>
      </div>
    </div>
    ```

### 2. Refactor `frontend/src/components/ResultList.css`
Replace or update the `.audio-player` CSS classes.

*   **`.audio-player`** (or `.audio-player-sleek`):
    -   `display: flex;`
    -   `align-items: center;`
    -   `gap: 16px;`
    -   `background: transparent;` (or very minimal `rgba(0,0,0,0.03)`)
    -   `padding: 8px 12px;`
    -   `border-radius: 99px;` (Pill shape)
    -   `border: 1px solid rgba(0,0,0,0.05);`

*   **`.sleek-visualizer`**:
    -   `flex: 1;` (Takes up all remaining space)
    -   `display: flex;`
    -   `align-items: center;` (Center vertically)
    -   `gap: 3px;`
    -   `height: 32px;` (Taller than previous 20px)

*   **`.bar`**:
    -   `width: 4px;`
    -   `background: #cbd5e1;` (Gray when inactive)
    -   `border-radius: 2px;`
    -   **Animation**: When active, toggle between heights using `scaleY` or `height` animations to simulate a voice waveform. Use a darker/primary color (e.g., `#2563eb`) when active.

*   **Buttons**:
    -   Remove large circular backgrounds.
    -   Use simple colors (`text-gray-600` hover `text-blue-600`).
    -   Ensure touch targets are still accessible (min 44px invisible padding).

### 3. Polish
*   Ensure the player only appears when the card is expanded or playing.
*   Verify the "Close/X" perception is addressed by clean design—if the user wants to "Stop" or "Close", they can simply click the Pause button or collapse the card.

