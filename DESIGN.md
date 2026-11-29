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
| Priority panels | Light red (#FCE8E8) for High, light orange (#FFF0DF) for Medium, light sage (#EAF4E5) for Low, and light blue-grey (#E8EDF3) for Unassessed. Use a subtle outline and a dot beside each written label. Reserve stronger red text for overdue work and blockers. |

Use shared surface, button, field, checkbox, row, and chevron styles. Favor soft panel corners, subtle surface depth, and fine dividers. Use white surfaces and spacing to organize the interface. Keep icons simple and consistently weighted. Use gentle state transitions and disable decorative movement when reduced motion is requested.

## Dashboard and controls

- Keep **Needs Your Input** above the board. Show what the team needs in a compact group and open the existing task drawer from each request. Resolving input and completing the task are separate actions.
- Arrange the priority groups in three desktop columns, two on tablets where space allows, and one on phones. Keep each pastel panel visible when empty and use white task cards. Use a short action title and leave project, owner, deadline, and essential status visible. Completed tasks keep their identity and show a checked control, quieter title, and written status.
- Use the same field and button styles in first-time onboarding and editable preferences. Ask one concise question per step. Require only the name. Keep preferences local and show a business goal after the visitor provides or approves one.
- Use the drawer for source evidence and details. Present it as a quiet side panel on larger screens and a full-width surface on mobile. Keep clear keyboard focus, Escape to close, and focus restoration. Use text alongside color cues and give primary controls a minimum 44-pixel touch target.

Check desktop and mobile at every UI milestone, tablet when layouts change, and a real phone before release. Check text wrapping, keyboard actions, contrast, and the reduced-motion experience. [Apple guidance on color](https://developer.apple.com/design/human-interface-guidelines/color) · [Apple guidance on typography](https://developer.apple.com/design/human-interface-guidelines/typography)

## Usability across the application

Design every page and interaction for someone who has never used Tasklet. Make the page’s purpose, available actions, and next step clear from the interface. Use short headings, familiar button labels, and conversational feedback. Keep the layout uncluttered and add contextual guidance beside the relevant action only when it helps. For task changes, show the old and new values and their source.

Reserve the task-level **Waiting on You** label for work explicitly blocked on the current visitor. Use **Needs Your Input** for the dashboard section. Describe the action and its reason in calm language that helps the visitor act proactively.

## First-time journeys

Use a compact light-blue welcome panel above the **Sample workspace**. Lead with **Know what matters. Know where you're needed.** and explain what the app does. Let both actions wrap on narrow screens.

- Lead with **Explore the demo** and give **Create your workspace** secondary emphasis. Ask only for a name to get started in a personal workspace, make further questions optional, and reuse saved preferences.
- In the demo, show both conversations and bundled proposals together with one **Confirm** action. Enable **Go to Business Priorities** after confirmation and take visitors to the High Priority section for the existing editing exercise. Offer workspace creation or replay at completion. Keep sample, demo, and personal views visually labelled.
- Clearly label the bundled demo and the **Preview notes** action when live AI is unavailable. Explain **Unassessed** beside its heading. Use the existing surfaces and typography for the optional About page.
- Keep **Your workspace** and **About** as the two top navigation links on every page. On the personal board, show one primary **Add updates** action with **Explore the demo** and **Edit preferences** as quieter actions. Each opens a dedicated page, with **Your workspace** in the header as the way back. Let actions wrap on smaller screens and keep onboarding in the existing Create your workspace flow.
- Keep the four About sections collapsed on arrival. Use the heading row and chevron to expand each section. Getting Started has three steps and keeps its in-text guided demo link.

Reuse approved components and test both journeys on desktop, tablet, and mobile. During independent review, ask a new visitor to identify what needs attention within five seconds, then let them complete the flow unassisted.
