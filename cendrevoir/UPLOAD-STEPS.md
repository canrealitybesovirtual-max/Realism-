# Getting the props into git from a phone (GitHub website)

Branch: claude/game-design-chat-8ccq5p
Do the uploads in this order. Each upload is one commit. After step 1 the game already has the props.
For each step: open the link, pick ALL files from the matching folder, then tap "Commit changes".
Files that already exist are replaced.

1. Game files (10 files from "1 - into cendrevoir")
   https://github.com/canrealitybesovirtual-max/Realism-/upload/claude/game-design-chat-8ccq5p/cendrevoir
   Commit message: Cendrevoir: CC0 props in PS1 style (game files)

2. Docs (2 files from "2 - into cendrevoir-docs")
   https://github.com/canrealitybesovirtual-max/Realism-/upload/claude/game-design-chat-8ccq5p/cendrevoir/docs

3. Converter tools (5 files from "3 - into cendrevoir-tools-props"). This is a new folder.
   The link below makes the folder, because the folder name is at the end of the upload address.
   https://github.com/canrealitybesovirtual-max/Realism-/upload/claude/game-design-chat-8ccq5p/cendrevoir/tools/props

4. Repo root (2 files from "4 - into repo root": CLAUDE.md and the new standalone)
   https://github.com/canrealitybesovirtual-max/Realism-/upload/claude/game-design-chat-8ccq5p
   This replaces the root cendrevoir-standalone.html you uploaded before. That one was the old build, without props.

If a link opens the wrong place: open the folder on the branch, then tap "Add file" > "Upload files".

Shortcut: upload only cendrevoir-props.patch, to any folder. The next session that can push runs
"git am cendrevoir-props.patch" and the commit lands as it is. Until then the game on the branch has no props.
