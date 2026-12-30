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
- **One file to install**: projects refer to the action with a single `uses` line, so script fixes do not have to be copied into each project.
- **Automatic**: records pushes from the GitHub website, GitHub Desktop and the command line, on every branch.
- **All in one place**: uploads from every branch are recorded on the default branch (usually `main`) and labelled with the branch they came from, so the record files do not cause merge conflicts.
- **No keys to set up**: uses GitHub's built-in `GITHUB_TOKEN` and has no packages to install.
- **Keeps your content**: only the automatic section of the README is updated.
- **Handles simultaneous pushes**: if the branch has moved on, it reads the latest version and tries again. It never force-pushes.
- **Totals for each member**: counts uploads and commits per person. Each commit counts once and merge commits are left out, so merging branches does not inflate the numbers.
- **Warns about lost records**: if records disappear while someone resolves a merge conflict, the Actions run shows a warning that lists them.
- **No duplicates**: re-running the same Actions run does not add a second record.

## Add it to your project

1. Create `.github/workflows/record-push.yml` in your project with this content:

   ```yaml
   name: Record team uploads

   on:
     push:
       branches: ['**']

   permissions:
     contents: write
     actions: read

   jobs:
     record:
       runs-on: ubuntu-latest
       timeout-minutes: 15
       steps:
         - uses: ccalice07/AutoRecordSystem@v1
   ```

   This is the only file you need. GitHub fetches the script for you, so there is nothing else to copy.

2. In your project, check that **Settings → Actions → General** allows Actions to run.
3. Commit and push to the default branch. That push becomes your first record.

The system adds a `github-actions[bot]` commit to the default branch after each push, so **run `git pull` before you push to the default branch**. Other branches are not affected. If protection rules on the default branch block direct writes, ask an administrator to adjust them.

## How it works

```text
push → record-push.yml starts → record-push.cjs reads the commits and file changes → a bot commit writes the record to the default branch
```

| Generated file | Contents |
|---|---|
| Automatic section of `README.md` | The latest records, 100 by default |
| `docs/team-activity/README.md` | Member totals and a table of all records |
| `docs/team-activity/pushes/<run ID>.md` | Full details of one upload |
| `docs/team-activity/index.json` | A machine-readable index |

## Settings

To change a setting, add `with` under `uses`. Anything you leave out keeps its default:

```yaml
      - uses: ccalice07/AutoRecordSystem@v1
        with:
          readme-limit: 50
          summary-limit: 3
```

| Input | Default | Description |
|---|---:|---|
| `readme-limit` | 100 | Number of recent records shown in the README |
| `summary-limit` | 5 | Maximum number of commits listed in each summary |

`@v1` picks up fixes to v1 automatically. To stay on one exact version, use `@v1.0.0`. See [CHANGELOG.md](CHANGELOG.md) (in Traditional Chinese) for what changed in each version.

For the full rules and limits, see [docs/team-activity/GUIDE.md](docs/team-activity/GUIDE.md) (in Traditional Chinese).

## Tests

GitHub runs the tests when you push a change to `action.yml` or `.github/scripts/`, or open a pull request with one. You can also run them on your own computer. They need Node.js and do not connect to GitHub:

```bash
node .github/scripts/test-record-push.cjs
```

## License

This project is released under the [MIT License](LICENSE). You are welcome to use, modify and share it, as long as you keep the original copyright and license notice.

## This project's upload records

This repository uses the system too. See the [latest records](README.md#本專案的上傳紀錄) or the [full table](docs/team-activity/README.md) (both in Traditional Chinese).
