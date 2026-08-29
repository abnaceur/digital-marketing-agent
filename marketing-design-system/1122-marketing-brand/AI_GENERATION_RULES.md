# AI Generation Rules

AI may create concepts, illustration, controlled campaign imagery, and non-evidentiary layout support. It may not recreate the logo, invent a learner/testimonial/event, fabricate a metric, or turn a concept into apparent product evidence.

## Documentary builder prompt

```text
Documentary photograph of a [age] [region/gender] builder actively [task].

Real artifact: [artifact]
Environment: [environment]
Camera: [angle/lens]
Lighting: [lighting]
Brand atmosphere: deep 1122 void, restrained cyan/blue reflection.
Negative space: [left/right/top]
Technically accurate: [components, ports, wiring, screen state, PPE]

Avoid: stock smile, classroom pose, floating hologram, robot head, fake code,
third-party logos, cyberpunk city, graduation imagery, malformed hands,
duplicated tools, blank or disconnected device.
```

Synthetic people must be labeled internally and must never be presented as actual 1122 learners, testimonials, community members, or event records. Do not reuse one generated face as a recurring “real” learner. Real-person likenesses require written permission and channel scope.

## System diagram prompt

```text
Create a precise system diagram showing:
INPUT → PROCESS → DECISION → TEST → OUTPUT

Style: 1122 system blueprint
Colors: void + one cyan system signal
Use: thin lines, nodes, open frames, dependency arrows, evidence labels
Avoid: circuit-board wallpaper, decorative network geometry, fake metrics
```

Diagrams are built structurally in SVG whenever possible. Generated image diagrams must be reconstructed as editable relationships before production.

## Technology accuracy

- AI: show SPECIFY → DELEGATE → INSPECT → VERIFY → OWN.
- IoT: verify sensor/board compatibility, wiring, power, protocol, units, timestamps, and action.
- Robotics: verify sensing, control, actuation, feedback, payload/work envelope, emergency stop, cable routing, and required PPE.
- Computers: hands/gaze/task align; ports, scale, keyboard, hinge, and connection make sense; composite verified code/UI when legibility matters.
- Infrastructure: show accurate request flow, boundaries, failure/recovery, deployment, trace/log/metric/test.

Generated technology is never evidence for a technology claim. Use a verified screenshot, photograph, test, or diagram.

## Negative prompt gate

Reject glowing brains, robot faces, circuit wallpaper, magic particles, posed typing, blank screens, incoherent wiring, malformed devices, fake code, graduation caps, classroom rows, certificate heroes, random gradients, five accents, logo redraws, futuristic fonts, glamour retouching, unsafe work, third-party marks, or copyrighted characters.

## Provenance sidecar

Store prompt, negative prompt, model/tool/version, seed when available, generation date, edits, reviewer, synthetic-person state, source files and SHA-256, rights/consent state, claim role (`concept-only` or `not-evidence`), and published derivative filenames. Never place credentials in this record.
