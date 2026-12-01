/** Built-in note templates, profession packs (Smart Onboarding), and local date helper. */

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const NOTE_TEMPLATES = [
  {
    id: "daily",
    icon: "📅",
    role: "General",
    name: "Daily note",
    tags: ["Daily"],
    title: () => `Daily note — ${todayISO()}`,
    body: () => `---
date: ${todayISO()}
status: active
tags: [Daily]
---

# ${todayISO()} — Daily plan

> [!tip] Focus
> What is the most important result today?

## Tasks
- [ ] First priority
- [ ] Second priority
- [ ] Review the day

## Notes
-

## Related notes
- [[]]
`,
  },
  {
    id: "study",
    icon: "🎓",
    role: "Student",
    name: "Study note (Feynman + FSRS)",
    tags: ["Study", "Notes"],
    title: () => `Study note — ${todayISO()}`,
    body: () => `---
date: ${todayISO()}
category: Study
mastery: learning
---

# Topic

**Explanation** — Explain the idea in plain language.

## Flashcards (auto-detected by FSRS)
- **Key concept**: Concise definition here
- What is the main tradeoff? :: Explain the answer here

## Core concepts
| Concept | Definition | Example |
| --- | --- | --- |
| Main idea | ... | ... |

## Practice
- [ ] Work through an example
- [ ] Review in FSRS Flashcards
`,
  },
  {
    id: "dev-rfc",
    icon: "💻",
    role: "Developer",
    name: "Architecture RFC & Runbook",
    tags: ["Engineering", "RFC"],
    title: () => `RFC — ${todayISO()}`,
    body: () => `---
date: ${todayISO()}
status: doing
priority: high
---

# Technical RFC

## Problem & Goals
- What are we solving?

## Architecture Diagram
\`\`\`mermaid
sequenceDiagram
Client->>API: POST /v1/sync
API->>Vault: Verify signature
Vault-->>Client: 200 OK
\`\`\`

## Implementation Checklist
- [ ] Schema & migrations
- [ ] Unit & integration tests
- [ ] Rollback plan
`,
  },
  {
    id: "research",
    icon: "🔬",
    role: "Researcher",
    name: "Literature & Experiment Log",
    tags: ["Research", "Paper"],
    title: () => `Research — ${todayISO()}`,
    body: () => `---
date: ${todayISO()}
type: paper
status: doing
---

# Hypothesis & Literature Review

## Hypothesis
- State the testable claim [^1].

## Experiment Results
| Run | Metric | Value | Notes |
| --- | --- | --- | --- |
| Baseline | Accuracy | 0.82 | Control |

## Next Steps
- [ ] Validate edge cases
- [ ] Import BibTeX references

[^1]: Author (Year). Paper Title. Venue.
`,
  },
  {
    id: "crm",
    icon: "💼",
    role: "Business",
    name: "Client CRM & Project Proposal",
    tags: ["Business", "CRM"],
    title: () => `Client CRM — ${todayISO()}`,
    body: () => `---
date: ${todayISO()}
type: client
status: doing
priority: high
---

# Client / Account Overview

- **Contact:** Name · Email
- **Stage:** Discovery / Proposal / Active
- **Value:** $0

## Deliverables & Timeline
- [ ] Scope sign-off
- [ ] First milestone delivery
- [ ] Final handoff & invoice
`,
  },
  {
    id: "writer",
    icon: "✍️",
    role: "Writer",
    name: "Article & Story Draft",
    tags: ["Writing", "Draft"],
    title: () => `Draft — ${todayISO()}`,
    body: () => `---
date: ${todayISO()}
status: doing
wordGoal: 1000
---

# Working Title

> [!note] Core Thesis
> One sentence summarizing why the reader should care.

## Outline
1. Opening hook
2. Core argument & evidence
3. Closing takeaway

## Draft
Start writing here…
`,
  },
  {
    id: "confidential",
    icon: "🛡️",
    role: "Medical / Legal",
    name: "Confidential Case / Intake Log",
    tags: ["Confidential", "Case"],
    title: () => `Case Log — ${todayISO()}`,
    body: () => `---
date: ${todayISO()}
classification: local-encrypted-only
status: todo
---

# Case Summary (AES-256 Local Only)

- **Reference ID:** —
- **Key Dates:** ${todayISO()}

## Chronology & Evidence
-

## Follow-up Actions
- [ ] Verify documents
- [ ] Prepare encrypted transfer ZIP if needed
`,
  },
  {
    id: "roadmap",
    icon: "↗",
    role: "Planning",
    name: "Course / Project Roadmap",
    tags: ["Roadmap"],
    title: () => `Roadmap — ${todayISO()}`,
    body: () => `# Roadmap goals

## Phase 1 — Foundations
- [ ] Define the outcome and choose a source
- [ ] Complete the first milestone

## Phase 2 — Practice
- [ ] Build a working prototype
- [ ] Document what worked

## Phase 3 — Review
- [ ] Verify against original goal
- [ ] Publish or archive
`,
  },
  {id: "meeting", icon: "🤝", role: "Work", name: "Meeting notes", tags: ["Meeting", "Work"], title: () => "Meeting notes — " + todayISO(), body: () => "## Agenda\n- \n\n## Decisions\n- \n\n## Action items\n- [ ] Owner — action — due date\n\n## Follow-up\n- "},
  {id: "weekly-review", icon: "📆", role: "General", name: "Weekly review", tags: ["Review", "Planning"], title: () => "Weekly review — " + todayISO(), body: () => "## Wins\n- \n\n## Lessons\n- \n\n## Unfinished tasks\n- [ ] \n\n## Next week priorities\n- [ ] \n\n## Habit check\n| Habit | Mon | Tue | Wed | Thu | Fri | Sat | Sun |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| | | | | | | | |"},
  {id: "language-log", icon: "🌍", role: "Student", name: "Language learning log", tags: ["Languages", "Study"], title: () => "Language learning log — " + todayISO(), body: () => "## Vocabulary\n| Word | Meaning | Example |\n| --- | --- | --- |\n| | | |\n\n## Listening and speaking\n- \n\n## Mistakes and corrections\n- \n\n## Review cards\n- New expression :: Meaning"},
  {id: "book-notes", icon: "📖", role: "Reader", name: "Book notes", tags: ["Reading", "Books"], title: () => "Book notes — " + todayISO(), body: () => "## Book details\n- Author: \n- Date started: \n\n## Main argument\n- \n\n## Key ideas and quotations\n- \n\n## What I will apply\n- [ ] "},
  {id: "exam-planner", icon: "🎯", role: "Student", name: "Exam preparation", tags: ["Study", "Exam"], title: () => "Exam preparation — " + todayISO(), body: () => "## Exam and target\n- Date: \n- Target score: \n\n## Topic checklist\n- [ ] \n\n## Practice log\n| Date | Task | Score | Improvement |\n| --- | --- | --- | --- |\n| | | | |\n\n## Weak areas\n- "},
  {id: "travel-plan", icon: "✈️", role: "General", name: "Travel itinerary", tags: ["Travel", "Planning"], title: () => "Travel itinerary — " + todayISO(), body: () => "## Destination and dates\n- \n\n## Itinerary\n| Day | Plan | Booking |\n| --- | --- | --- |\n| | | |\n\n## Budget\n- \n\n## Packing checklist\n- [ ] Documents\n- [ ] Essentials"},
  {id: "budget-log", icon: "💰", role: "General", name: "Monthly budget", tags: ["Finance", "Planning"], title: () => "Monthly budget — " + todayISO(), body: () => "## Income\n| Source | Amount |\n| --- | --- |\n| | |\n\n## Expenses\n| Category | Planned | Actual |\n| --- | --- | --- |\n| | | |\n\n## Savings and priorities\n- "},
  {id: "health-habit", icon: "🌿", role: "General", name: "Habit and wellness log", tags: ["Habits", "Wellbeing"], title: () => "Habit and wellness log — " + todayISO(), body: () => "## Daily routine\n- [ ] Movement\n- [ ] Sleep routine\n- [ ] Hydration\n\n## Energy and mood\n- \n\n## What helped\n- \n\n## Tomorrow\n- [ ] "},
  {id: "bug-report", icon: "🐞", role: "Developer", name: "Bug report and QA", tags: ["Engineering", "QA"], title: () => "Bug report and QA — " + todayISO(), body: () => "## Summary\n- \n\n## Environment\n- Version / OS / screen size: \n\n## Reproduction steps\n1. \n2. \n\n## Expected / actual\n- Expected: \n- Actual: \n\n## Verification\n- [ ] Regression test"},
  {id: "personal-journal", icon: "🌅", role: "General", name: "Reflection journal", tags: ["Journal", "Review"], title: () => "Reflection journal — " + todayISO(), body: () => "## Today I noticed\n- \n\n## What went well\n- \n\n## What challenged me\n- \n\n## What I learned\n- \n\n## One thing for tomorrow\n- [ ] "},
  {id: "project-kickoff", icon: "🚀", role: "Work", name: "Project kickoff", tags: ["Projects", "Planning"], title: () => "Project kickoff — " + todayISO(), body: () => "## Purpose and outcome\n- Why this project matters:\n- Success criteria:\n\n## Scope\n- In scope:\n- Out of scope:\n\n## Milestones\n| Milestone | Owner | Due | Status |\n| --- | --- | --- | --- |\n| Kickoff | | | Planned |\n\n## Risks and dependencies\n- \n\n## Next actions\n- [ ] Confirm ownership\n- [ ] Schedule review"},
  {id: "decision-record", icon: "⚖️", role: "Work", name: "Decision record", tags: ["Decisions", "Work"], title: () => "Decision record — " + todayISO(), body: () => "## Decision to make\n- Context and deadline:\n\n## Options\n| Option | Benefits | Costs | Risks |\n| --- | --- | --- | --- |\n| A | | | |\n| B | | | |\n\n## Decision and rationale\n- \n\n## Review date\n- [ ] Revisit assumptions"},
  {id: "lesson-plan", icon: "🧑‍🏫", role: "Teacher", name: "Lesson plan", tags: ["Teaching", "Study"], title: () => "Lesson plan — " + todayISO(), body: () => "## Learning objectives\n- By the end, students can:\n\n## Materials\n- \n\n## Lesson sequence\n| Time | Activity | Evidence of learning |\n| --- | --- | --- |\n| 5 min | Warm-up | |\n| 15 min | Guided practice | |\n| 10 min | Independent task | |\n\n## Assessment and homework\n- [ ] Exit ticket\n- [ ] Assign practice\n\n## Reflection\n- "},
  {id: "career-plan", icon: "🧭", role: "Career", name: "Career development plan", tags: ["Career", "Goals"], title: () => "Career development plan — " + todayISO(), body: () => "## Target role\n- Role and motivation:\n\n## Skill gap\n| Skill | Current | Target | Evidence |\n| --- | --- | --- | --- |\n| | | | |\n\n## Learning milestones\n- [ ] Build a portfolio project\n- [ ] Request feedback\n\n## Opportunities and contacts\n- \n\n## Review date\n- "},
  {id: "research-reading", icon: "🔎", role: "Researcher", name: "Research paper reading log", tags: ["Research", "Reading"], title: () => "Research paper reading log — " + todayISO(), body: () => "## Citation\n- Authors:\n- Title / DOI / link:\n\n## Research question\n- \n\n## Methods and data\n- \n\n## Key findings\n- \n\n## Limitations and critique\n- \n\n## Follow-up sources\n- "},
  {id: "content-calendar", icon: "🎬", role: "Creator", name: "Content calendar", tags: ["Creative", "Planning"], title: () => "Content calendar — " + todayISO(), body: () => "## Audience and goal\n- \n\n## Upcoming content\n| Publish date | Channel | Topic | Status |\n| --- | --- | --- | --- |\n| | | | Idea |\n\n## Production checklist\n- [ ] Draft\n- [ ] Review\n- [ ] Publish\n\n## Results and lessons\n- "},
  {id: "recipe-collection", icon: "🍲", role: "General", name: "Recipe collection", tags: ["Cooking", "Food"], title: () => "Recipe collection — " + todayISO(), body: () => "## Recipe and servings\n- Servings:\n- Prep / cook time:\n\n## Ingredients\n- [ ] \n\n## Instructions\n1. \n2. \n\n## Variations and notes\n- \n\n## Rating / next time\n- "},
  {id: "event-plan", icon: "🎟️", role: "General", name: "Event planner", tags: ["Events", "Planning"], title: () => "Event planner — " + todayISO(), body: () => "## Event overview\n- Date and venue:\n- Guests and objective:\n\n## Schedule\n| Time | Activity | Responsible |\n| --- | --- | --- |\n| | | |\n\n## Budget and bookings\n- [ ] Confirm venue\n- [ ] Send invitations\n- [ ] Confirm equipment\n\n## Contingency plan\n- "},
  {id: "workout-log", icon: "🏋️", role: "General", name: "Training and workout log", tags: ["Fitness", "Habits"], title: () => "Training and workout log — " + todayISO(), body: () => "## Session objective\n- \n\n## Workout\n| Exercise | Sets | Reps / time | Load | Notes |\n| --- | --- | --- | --- | --- |\n| | | | | |\n\n## Recovery and energy\n- \n\n## Next session\n- [ ] Plan progression"},
  {id: "personal-inventory", icon: "📦", role: "General", name: "Personal inventory", tags: ["Organization", "Home"], title: () => "Personal inventory — " + todayISO(), body: () => "## Inventory\n| Item | Category | Location | Condition |\n| --- | --- | --- | --- |\n| | | | |\n\n## Important documents\n- \n\n## Maintenance and review\n- [ ] Update locations\n- [ ] Review items to repair or donate"},
];

export const PROFESSION_PACKS = [
  {
    id: "student",
    name: "Student & Teacher",
    desc: "Feynman study notes, FSRS flashcards, exam roadmap",
    notes: () => [
      {title: `Study Hub — ${todayISO()}`, tags: ["Study"], body: NOTE_TEMPLATES.find(t => t.id === "study").body(), useAvailableTitle: true},
      {title: `Exam Roadmap — ${todayISO()}`, tags: ["Roadmap", "Study"], body: NOTE_TEMPLATES.find(t => t.id === "roadmap").body(), useAvailableTitle: true},
    ],
  },
  {
    id: "developer",
    name: "Developer & Engineer",
    desc: "Architecture RFC, Mermaid Sequence diagrams, runbooks",
    notes: () => [
      {title: `System Architecture RFC`, tags: ["Engineering", "RFC"], body: NOTE_TEMPLATES.find(t => t.id === "dev-rfc").body(), useAvailableTitle: true},
    ],
  },
  {
    id: "researcher",
    name: "Scientist & Researcher",
    desc: "Literature review, experiment log, BibTeX & footnotes",
    notes: () => [
      {title: `Literature Review Hub`, tags: ["Research", "Paper"], body: NOTE_TEMPLATES.find(t => t.id === "research").body(), useAvailableTitle: true},
    ],
  },
  {
    id: "business",
    name: "Business, PM & Freelancer",
    desc: "Client CRM, project milestones, Gantt & Kanban workflow",
    notes: () => [
      {title: `Client CRM Pipeline`, tags: ["Business", "CRM"], body: NOTE_TEMPLATES.find(t => t.id === "crm").body(), useAvailableTitle: true},
    ],
  },
  {
    id: "writer",
    name: "Writer & Journalist",
    desc: "Daily word goals, outlines, DOCX & EPUB publishing",
    notes: () => [
      {title: `Article Draft — ${todayISO()}`, tags: ["Writing"], body: NOTE_TEMPLATES.find(t => t.id === "writer").body(), useAvailableTitle: true},
    ],
  },
  {
    id: "confidential",
    name: "Medical, Legal & Private",
    desc: "Zero-cloud AES-256 case logs & encrypted transfer workflow",
    notes: () => [
      {title: `Confidential Case Log`, tags: ["Confidential"], body: NOTE_TEMPLATES.find(t => t.id === "confidential").body(), useAvailableTitle: true},
    ],
  },
];
