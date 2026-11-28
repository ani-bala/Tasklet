# Tasklet design guidelines

The project owner approved the current visual design. Reuse these styles for new functionality and defer visual refinements until explicitly requested.

## Visual direction

Design Tasklet as a calm, approachable productivity workspace. Draw inspiration from Apple.com’s deliberate spacing and typography and from the Human Interface Guidelines’ guidance on hierarchy, adaptable layouts, and meaningful color. Use Tasklet’s own wordmark and interface. [Apple.com](https://www.apple.com/) · [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/)

Use the native system font on Apple devices, followed by Segoe UI and system fallbacks. Give the personalized greeting a warm, centered presentation. Use moderate heading weights and a readable body size. Let the greeting, decision summary, and optional business goal establish the hierarchy without an oversized promotional header.

## Shared visual system

Use the design tokens in `app/globals.css` on the dashboard and Add updates, and reuse them for future screens such as Sources.

| Token | Use |
|---|---|
| Canvas `#F5F5F7` | Page background and quiet grouped content. |
| Surface `#FFFFFF` | Navigation, cards, forms, and drawer. |
| Ink `#1D1D1F` | Titles and primary text. |
| Muted `#6E6E73` | Metadata and explanatory copy. |
| Accent `#007AFF` | Focus indicators and checked controls. Use the darker Action token `#0064D4` for small blue text and white-on-blue buttons to maintain contrast. |
| Priority accents | Muted rose, amber, and sage dots beside written priority labels. Reserve stronger red text for overdue work and blockers. |

Use shared surface, button, field, checkbox, row, and chevron styles. Favor soft panel corners, subtle surface depth, and fine dividers. Use white surfaces and spacing to organize the interface. Keep icons simple and consistently weighted. Use gentle state transitions and disable decorative movement when reduced motion is requested.

## Dashboard and controls

- Keep **Waiting on you** above the board. Show what the team needs in a compact group and open the existing task drawer from each request. Resolving input and completing the task are separate actions.
- Keep High, Medium, and Low priority in three desktop columns, two on tablets where space allows, and one on phones. Use a short action title and leave project, owner, deadline, and essential status visible. Group rows on white surfaces with small priority markers. Completed tasks keep their identity and show a checked control, quieter title, and written status.
- Use the same field and button styles in first-time onboarding and editable preferences. Ask one concise question per step. Require only the name. Keep preferences local and show a business goal after the visitor provides or approves one.
- Use the drawer for source evidence and details. Present it as a quiet side panel on larger screens and a full-width surface on mobile. Keep clear keyboard focus, Escape to close, and focus restoration. Use text alongside color cues and give primary controls a minimum 44-pixel touch target.

Check desktop and mobile at every UI milestone, tablet when layouts change, and a real phone before release. Check text wrapping, keyboard actions, contrast, and the reduced-motion experience. [Apple guidance on color](https://developer.apple.com/design/human-interface-guidelines/color) · [Apple guidance on typography](https://developer.apple.com/design/human-interface-guidelines/typography)

## First-time usability

A first-time visitor should be able to complete each workflow without a walkthrough. Give each stage an obvious next action, including the next demo submission after confirmation. Use short, conversational guidance and explain changes with the old and new values and their supporting source. Keep feedback near the action and avoid unnecessary pop-ups or lengthy instructions. Apply this acceptance criterion to the existing demo and all future pages. During review, ask a new visitor to identify what needs their attention from the greeting within five seconds, then let them complete the flow unassisted.
