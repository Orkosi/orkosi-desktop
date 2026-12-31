# Local document drafts

A signed-in user can make a separate file for a written task. The original task stays in its queue or keeps its current state. Its normal costs and review process still apply. Saving a draft never submits the file, takes ownership of a task or sends an email.

Use a trusted llama.cpp server bound only to IPv4 loopback, with the local model alias `local/qwen-coder`. Set `ORKOSI_DESKTOP_DRAFT_PORT` to its port before launching Desktop. This opt-in action is off by default. Only enable it on a machine where you control the process listening on that port. The model service receives the title and details of each confirmed request. No signed-in credentials accompany the model request.

On the task page, choose **Save local draft**, confirm, then pick where to save. Desktop reads the current task through the signed-in session. It writes PDF reports, Markdown text and email drafts, or simple CSV and JSON exports. Attachments and other project context are excluded. There is no cloud fallback.

Review every file. The experimental English formatter handles a small set of common shapes. It can calculate changes for two whole-number counts, compare whole-number prices with fixed delivery, and apply a packing checklist for a single item in a box. These layouts combine model-extracted values with local rules. They cannot verify that the model associated every number correctly. The simple CSV check can reject valid quoted fields and negative values. Unsupported shapes may need editing. No generated instructions have independent safety certification.

## Reserve a task and submit it for review

On a server supporting document work, the signed-in creator with write access can choose **Work locally** on an unclaimed customer document in the queue. Confirm to put the task on hold before generating the file. A task already taken by a worker cannot be reserved. Use **Save fresh draft** to try again if drafting or saving fails. **Release reservation** returns the task to normal processing, which may use credits. A hold stays in place until submission or release.

Read the saved file before choosing **Submit for review**. Confirm the product. Desktop uploads only the unchanged file from the last successful save for that reservation. Keep the file in place. Desktop keeps the path and checksum in this profile so you can retry after a restart. If a submission fails, the file remains yours. Repeating the same submission cannot create a second output. If the task brief changed, release the reservation and start again.

The server accepts up to 512 KiB. Reports must be readable, plain PDFs of up to twelve pages. Email drafts need a subject and body. Text and email use UTF-8 Markdown. Data tasks use nonempty JSON arrays or objects, or simple rectangular CSV with no quoted fields or formula prefixes. Submission moves the task to review. It does not approve the file or send mail.
