# RockServ website

`index.html` is the finished site in one file: script, fonts and logo are all
inside it. Put that file on any host and it works.

To change something, edit `src/` and rebuild:

```bash
cd website
npm install
npm run build
```

| File | What it is |
|---|---|
| `src/page.html` | All the words |
| `src/page.css` | Colours, type, layout |
| `src/rock.js` | The Rock, the sea, the Levanter, the night version |
| `src/leak.js` `dark.js` `drab.js` `loose.js` | The four things to fix |
| `src/tools.js` | The hammer, the van and the rest |
| `src/main.js` | Ties it together, how-it-works steps, commission slider |

The commission slider repeats the rule in
`supabase/functions/create-job-payment` (10% up to £500, 5% above). If that
changes, change it in `src/main.js` too.
