# Contributing to Core Shadows

Thank you for your interest. Core Shadows is a teaching tool, and reports from instructors and students who use it are the most useful contributions of all.

## Reporting a problem or asking a question

Open an issue at https://github.com/NeoGio73/core-shadows/issues. Please include:

- what you were doing (which module and step, which view, which year),
- what you expected and what happened instead,
- the device and browser (for example, iPad Safari 18 or Windows Chrome 131), and the graphics setting shown at the bottom of the panel,
- a screenshot if the globe looks wrong.

Questions about using Core Shadows in a course are welcome as issues too.

## Suggesting a change

For a small fix (a typo, a broken link, a wrong number), open a pull request. For anything larger, such as a new module or a change to how students are scored, please open an issue first so we can talk it over.

## Working on the code

The page is plain HTML, CSS and JavaScript modules in `docs/`, with no build step:

- `docs/index.html`: the panel and its controls
- `docs/styles.css`: the page's look
- `docs/geofield.js`: the field math (no dependencies; also run by the tests in Node)
- `docs/app.js`: the globe, the modules, graphics settings and the completion code

To try it locally, serve the folder (for example `python -m http.server -d docs 8000`) and open http://localhost:8000.

The data files in `docs/data/` are built by the scripts in `scripts/` from the published CHAOS-8.7 model (see the README).

## Tests

```
python -m pip install -r requirements-test.txt
python -m playwright install chromium
python -m pytest -v
```

`tests/test_field.py` checks the Python field code against an independent implementation (ppigrf), the browser's JavaScript against the Python code, and the numbers quoted in the paper against the data files. `tests/test_e2e.py` drives the page in a headless browser through Explore, both modules, the completion code, the summary, the instructor checker and the module resets. Both run on every push through GitHub Actions. Please make sure they pass before opening a pull request.

## Code of conduct

Be kind and constructive. Harassment or disrespect of any kind is not welcome in issues, pull requests or discussions.
