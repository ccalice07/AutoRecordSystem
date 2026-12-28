# AutoRecordSystem

[繁體中文](README.md) | **English**

AutoRecordSystem uses GitHub Actions to record who uploaded what, and when. Each time a teammate pushes, it writes the account, time, commit messages and file changes into a table in your project's README, so nobody has to keep an update log by hand.

## What it looks like

A section like this appears in your README (made-up example):

> | Time (Asia/Taipei) | Uploaded by | Branch | Changes |
> |---|---|---|---|
> | 2026-01-02 14:30:05 +08:00 | member-a | feature/login | Add login page |
> | 2026-01-02 11:12:40 +08:00 | member-b | main | Fix data loading error; Add tests |

Click an entry under Changes to see every commit in that upload, with the lines added and deleted in each file.

The example is translated. The headings and labels the system generates are in Traditional Chinese; commit messages appear as they were written.

## Features

- **Made for group projects**: teammates and teachers can see every upload by opening the README. The generated tables are in Traditional Chinese.
- **Separates uploader from commit author**: when someone pushes a teammate's work or merges a branch, you can still see who uploaded it and who wrote it.
- **Keeps full details of every upload**: lists each commit and the lines added and deleted in each file. The README shows only recent records, but older details are kept.
- **Automatic**: records pushes from the GitHub website, GitHub Desktop and the command line, on every branch.
- **All in one place**: uploads from every branch are recorded on the default branch (usually `main`) and labelled with the branch they came from, so the record files do not cause merge conflicts.
- **No keys to set up**: uses GitHub's built-in `GITHUB_TOKEN` and has no packages to install.
- **Keeps your content**: only the automatic section of the README is updated.
- **Handles simultaneous pushes**: if the branch has moved on, it reads the latest version and tries again. It never force-pushes.
- **No duplicates**: re-running the same Actions run does not add a second record.

## Add it to your project

1. Copy these files to the same paths in your project:

   ```text
   .github/workflows/record-push.yml
   .github/scripts/record-push.cjs
   .github/scripts/test-record-push.cjs
   docs/team-activity/GUIDE.md
   ```

   To run the tests automatically whenever you change the scripts, also copy `.github/workflows/test.yml` (optional).

   **Do not copy** the other files in `docs/team-activity/`. They are this project's own records, and the system creates new ones for you.

2. In your project, check that **Settings → Actions → General** allows Actions to run.
3. Commit and push to the default branch. That push becomes your first record.

The system adds a `github-actions[bot]` commit to the default branch after each push, so **run `git pull` before you push to the default branch**. Other branches are not affected. If protection rules on the default branch block direct writes, ask an administrator to adjust them.

## How it works

```text
push → record-push.yml starts → record-push.cjs reads the commits and file changes → a bot commit writes the record to the default branch
```

| Generated file | Contents |
|---|---|
| Automatic section of `README.md` | The latest 100 records |
| `docs/team-activity/README.md` | A table of all records |
| `docs/team-activity/pushes/<run ID>.md` | Full details of one upload |
| `docs/team-activity/index.json` | A machine-readable index |

Common settings are in `.github/scripts/record-push.cjs`. Change `README_LIMIT` to set how many records the README shows. To use another time zone, edit the `taipei` function and the table headings that mention it.

For the full rules and limits, see [docs/team-activity/GUIDE.md](docs/team-activity/GUIDE.md) (in Traditional Chinese).

## Tests

GitHub runs the tests when you push a change to `.github/scripts/`. You can also run them on your own computer. They need Node.js and do not connect to GitHub:

```bash
node .github/scripts/test-record-push.cjs
```

## This project's upload records

This repository uses the system too. See the [latest records](README.md#本專案的上傳紀錄) or the [full table](docs/team-activity/README.md) (both in Traditional Chinese).
