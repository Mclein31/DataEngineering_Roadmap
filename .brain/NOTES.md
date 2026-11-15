---
type: project-brain
title: Data Engineering Roadmap — Notes
project: DataEngineering_Roadmap
last_updated: 2026-11-15
---

# 📝 Data Engineering Roadmap — Notes

## Unresolved wikilinks are intentional
A 2026-11-15 scan found 903 wikilinks. All resolve except 12 targets that are examples, not real notes:
- `99 - Templates/` (Lesson, Monthly and Resource templates): `[[PREREQ-LESSON]]`, `[[NEXT-LESSON]]`, `[[MODULE-OVERVIEW]]`, `[[LESSON-01]]`–`[[LESSON-04]]`, `[[Project Name]]`.
- `00 - Dashboard/Daily Log.md` and `Weekly Review.md`: example entries such as `[[Lesson ID - Title]]` and `[[LESSON-01]]`.
- `03 - Python/PY-02 …` (`dict[str, Any]` in code) and `01 - Roadmap/Weekly Study System.md` (the word "wikilinks") are text that looks like a link.
Ignore these when auditing for broken links.

## Link syntax gotcha
Links inside Markdown tables escape the pipe (`[[Note\|Alias]]`). A naive link checker reads the trailing backslash as part of the target and reports false breaks.

## Lesson IDs
155 notes carry an `id:` frontmatter field (the 137 lessons plus other notes). Lesson files are named `<ID> - <Title>.md`, e.g. `LNX-01 - Shell Navigation and Permissions.md`.
