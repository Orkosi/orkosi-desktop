# Local document drafts in development

A signed-in developer can make a separate file for a written task. The original task stays in its queue or keeps its current state. Its normal costs and review process still apply. Saving a draft never submits the file, takes ownership of a task or sends an email.

Use a trusted llama.cpp server bound only to IPv4 loopback, with the local model alias `local/qwen-coder`. Set `ORKOSI_DESKTOP_DRAFT_PORT` to its port before launching Desktop in development or against a custom IPv4 loopback workspace. The action is off by default and unavailable on the production stage. Only enable it on a machine where you control the process listening on that port. The model service receives the title and details of each confirmed request. No signed-in credentials accompany the model request.

On the task page, choose **Save local draft**, confirm, then pick where to save. Desktop reads the current task through the signed-in session. It writes PDF reports, Markdown text and email drafts, or simple CSV and JSON exports. Attachments and other project context are excluded. There is no cloud fallback.

Review every file. The experimental English formatter handles a small set of common shapes. It can calculate changes for two whole-number counts, compare whole-number prices with fixed delivery, and apply a packing checklist for a single item in a box. These layouts combine model-extracted values with local rules. They cannot verify that the model associated every number correctly. The simple CSV check can reject valid quoted fields and negative values. Unsupported shapes may need editing. No generated instructions have independent safety certification.
