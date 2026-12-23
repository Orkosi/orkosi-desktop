# Notices

Orkosi for desktop is published under the MIT License (see `LICENSE`), Copyright (c) 2026 Orkosi. The name Orkosi,
its logo, its mascot and its pixel icons are Orkosi's marks: the licence of the code does not give a right to them.
The app is built with open-source software; the licences of the packages it ships are in their folders under
`node_modules`.

The Build place follows Orca (https://github.com/stablyai/orca, MIT License, Copyright (c) 2026 Lovecast Inc.):

- the idea of one git worktree per piece of work with a coding tool in a terminal beside it;
- the way a coding tool's own hook events read as "working", "asks for the person" and "finished"
  (`src/main/agent-hooks.js`, after Orca's `src/shared/agent-hook-listener`);
- the two project files a new folder is prepared from, `orca.yaml` (`scripts.setup`, `scripts.archive`,
  `issueCommand` with its `{{artifact_url}}` and `{{issue}}`) and `.worktreeinclude` (`src/main/setup.js`), read in
  Orca's format so a project set up for Orca works here unchanged;
- the launch arguments of the coding tools (`src/main/agents.js`), checked against Orca's catalogue;
- a detached process that owns the terminals and replays their screen from a headless xterm, so they outlive
  the app (`src/daemon/pty-host.js`, after Orca's terminal daemon);
- a coding tool's conversation shown as a chat while the tool stays in its terminal: the messages read from the
  tool's own conversation file, a message typed into the terminal as a paste with Enter as a later write of its
  own, a request for leave answered with the first choice or Escape of the tool's prompt (`src/main/transcript.js`,
  `src/main/terminals.js`, after Orca's terminal-backed chat in `src/main/native-chat` and
  `src/renderer/src/components/native-chat/session/terminal`);
- where the tools keep the records of their earlier conversations and how one is continued by its name
  (`src/main/sessions.js`, after Orca's `src/main/claude/claude-cli-conversations.ts` and its Codex session scanner).

- a command inside the app's terminals with which one coding tool starts others in their own worktrees
  (`src/main/orchestrate.js`, after the idea of Orca's "Orchestrate Agents" and its command-line tool; the
  commands and their words are Orkosi's own);
- choosing an element of a page in the built-in preview and handing it to the coding tool (`src/main/point.js`,
  after the idea of Orca's "Design Mode");
- a message a coding tool is started on at set times (`src/main/schedules.js`, after the idea of Orca's
  automations);
- words looked for in the tools' own conversation records, and the use counted from them
  (`src/main/session-search.js`, `src/main/usage.js`, after the idea of Orca's session search and usage pages);
- commands kept per project, the board of all the work, the issues of Linear as a place to start a branch from,
  and a folder on another computer through `ssh` (`src/main/commands.js`, `src/renderer/src/Board.jsx`,
  `src/main/linear.js`, `src/main/remote.js`, after the ideas of Orca's quick commands, its board, its Linear
  connection and its SSH workspaces; Orca runs a relay of its own on the other computer, this app only the
  person's `ssh` in a terminal);
- a repository of GitLab read with the person's own `glab` (`src/main/gitlab.js`): the way it is asked (GitLab's
  REST paths through `glab api`, the host named in `GITLAB_HOST`, the hosts read from `glab auth status`)
  follows Orca's GitLab support; the code is this app's own;
- the ports the programs of a folder listen on (`src/main/ports.js`): the way of finding them (the listeners
  first, then the working folder of each, and the folder as the owner) follows Orca's ports panel, as does a port
  of another computer brought here through `ssh`; the code is this app's own;
- the computer kept awake while a coding tool works, and a note kept on a folder (`src/main/awake.js`,
  `setNote` in `src/main/workspaces.js`), after the ideas of Orca's "keep computer awake" and its workspace
  comment; keyboard shortcuts the person changes (`src/main/keys.js`), after the idea of Orca's shortcut
  settings; Orkosi in the menu bar (`src/main/tray.js`), after the idea of Orca's system tray; more than one
  account of a coding tool (`src/main/accounts.js`), after the idea of Orca's accounts, done here only by
  pointing the tool at a settings folder of its own and never by handling its sign-in; the list of skills and
  servers of a folder (`src/main/kit.js`), after the idea of Orca's skills and MCP servers pages, read only here;
- the issues Jira has for the person (`src/main/jira.js`): the paths asked follow Orca's Jira support; the code is
  this app's own.
- the issues a Gitea, a Forgejo or Codeberg has for the person (`src/main/gitea.js`): Orca reads the pull requests
  of a Gitea with a token sent the same way; this app reads the issues assigned to the person instead, through
  Gitea's own API. The code is this app's own.

- the work in the left bar under who does it, each with a line that says how many are at work (`groupsOf` in
  `src/renderer/src/worklist.js`), after the idea of the "Bots" list of Orca's left bar; here the groups are the
  agents of the person's Orkosi workspace and the tasks are Orkosi's;
- the model of a conversation chosen among those the tool offers (`setModel` in `src/main/direct-chat.js`), after
  the idea of Orca's model choice; Orca keeps a list of models of its own, this app only shows what the person's
  tool answers when it starts;
- the mark on a folder with something not seen yet, a folder that is muted, and notices with a sound or silently
  (`src/main/notices.js`), after the ideas of Orca's unread workspaces and its notification settings;
- the files of a folder as a tree with a name typed in its row, and a picture, a Markdown page and a table shown in
  place of the text (`src/renderer/src/FileTreeActions.jsx`, `src/renderer/src/FilePreview.jsx`), after the behaviour
  of Orca's file explorer (`src/renderer/src/components/right-sidebar/file-explorer`) and its viewers
  (`src/renderer/src/components/editor/document-images`, `markdown-preview` and `csv`).
- the line at the foot of the window and the view of the computers (keep awake, processors and memory of this
  computer and of the others, ports, a newer version), after Orca's status bar and its resource views. How memory is
  counted on a Mac is the app's own (the way Activity Monitor counts it), and so is every line of the code;
- how much a coding tool asks before it acts as a menu of the message box, the effort beside the model and the ring
  for the conversation, after Orca's message box. Full access behind a second yes is the app's own.

These parts were written for this app from Orca's behaviour and documentation.

These files are adapted from Orca's source and carry Orca's copyright line and the full MIT notice at their top, as
the licence asks:

- `src/main/term-signals.js`: how a window title and a program status report read as a tool's state, after Orca's
  `src/shared/agent-status/title` and `src/shared/program-status`;
- `src/main/agents.js`: for the coding tools beyond the first five, the command each is found by and the way each
  takes a first message, after the table in Orca's `src/shared/agent-launch/catalog/tui-agent-config.ts`;
- `src/main/transcript-codex.js`: which records of a Codex session file are shown and the shapes they are read
  from, after Orca's `src/main/native-chat/transcript-decoding/transcript-line-decoders-codex.ts`;
- `src/renderer/src/ToolIcon.jsx` and the pictures in `src/renderer/src/tool-icons`: the mark shown beside the name of
  each coding tool, after Orca's `src/renderer/src/components/status-bar/accounts/provider-icons.tsx`,
  `src/renderer/src/components/agent/icons/AgentIcon.tsx` and `src/shared/agent-icons`. Each mark belongs to the
  maker of its tool and is shown only to name that tool;
- `src/main/draft-prompt.js`: what a coding tool is asked for a commit message or a pull request, how the change is
  cut to a length and how the answer is cleaned, after Orca's `src/shared/source-control/ai/generation`;
- `src/main/check-log.js`: which part of a failed check's log is shown, the line it opens at and the message that
  hands it over, after Orca's `src/shared/source-control/checks` and
  `src/renderer/src/components/right-sidebar/checks-panel/logs`;
- `src/main/pull-more.js`: the ways of merging and what stands in the way of a merge, after Orca's
  `src/shared/github/pull-requests/merge`;
- `src/renderer/src/TerminalFind.jsx` and `src/renderer/src/terminal-find.js`: the find bar over a terminal and how
  its search is asked, after Orca's `src/renderer/src/components/terminal-pane/search`;
- `src/main/schedule-cron.js`: how a cron expression is read and its next time found, after Orca's
  `src/shared/automations/scheduling`;
- `src/renderer/src/csv/csv-parse.js` and `src/renderer/src/csv/csv-delimiter.js`: a CSV file read as rows, and what
  separates its cells, copied from Orca's `src/renderer/src/components/editor/csv/document/csv-parse.ts` and
  `csv-delimiter-detection.ts` with the types removed;
- `src/main/file-changes.js`: a file or folder made, renamed and deleted without replacing another, after Orca's
  `src/main/filesystem/local-file-io/filesystem-create-path.ts`, `src/main/filesystem/filesystem-rename-collision.ts`,
  `src/main/filesystem/windows-entry-name.ts` and `src/main/ipc/filesystem/mutations/filesystem-write-handlers.ts`;
- `src/main/review-notes-format.js`: the message a batch of review notes becomes, after Orca's
  `src/shared/file-review/diff-comments-format.ts`;
- `src/renderer/src/review-lines.js`: the lines a note is about and a draft carried through a change of its file,
  after `diff-comment-line-range.ts` and `diff-comment-draft-remap.ts` of Orca's
  `src/renderer/src/components/diff-comments` and its `src/renderer/src/lib/source-control/review/comments`;
- `src/renderer/src/ReviewNotes.jsx`: the list of the notes, the field one is written in and sending them together,
  after Orca's `src/renderer/src/components/right-sidebar/source-control/notes`, `components/diff-comments` and
  `components/editor/review-note-delivery`;
- `src/renderer/src/load-scheduler.js` and `src/renderer/src/AllChanges.jsx`: all the changes in one view and the
  order its files are read in, after Orca's `src/renderer/src/components/editor/combined-diff`.

How a tool is run once for a draft (`src/main/draft-text.js`, and the `draft` options in `src/main/agents.js`)
follows Orca's `src/main/text-generation` and `src/shared/text-generation/launch`; the code is this app's own.

Any further file adapted from Orca's source does the same and is listed here.

Permission is hereby granted by that licence, free of charge, to any person obtaining a copy of Orca to deal in it
without restriction, provided its copyright notice and permission notice are included in all copies or substantial
portions of it.
