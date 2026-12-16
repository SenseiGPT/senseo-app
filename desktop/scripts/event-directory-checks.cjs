const assert = require('node:assert/strict');
module.exports = async function checkEventDirectories({ window, evaluate, waitFor, click, fill }) {
  const date = offset => {
    const value = new Date();
    value.setDate(value.getDate() + offset);
    return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
  };
  const titles = () => evaluate("[...document.querySelectorAll('.event-directory-list strong')].map(node => node.textContent)");
  const fieldId = label => evaluate(`[...document.querySelectorAll('.tournament-toolbar label')].find(node => node.textContent === ${JSON.stringify(label)}).htmlFor`);
  const choose = async (label, value) => {
    const id = await fieldId(label);
    await evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
    await waitFor(`document.getElementById(${JSON.stringify(id + '-options')}).matches(':popover-open')`);
    await evaluate(`document.getElementById(${JSON.stringify(id + '-options')}).querySelector('[data-value="${value}"]').click()`);
  };
  for (const [scope, label, noun] of [['camps', 'Лагери', 'лагер'], ['exams', 'Изпити', 'изпит']]) {
    const entries = [
      { title: 'Минал ' + noun, start: -20, end: -10, location: 'Варна' },
      { title: 'Текущ ' + noun, start: scope === 'camps' ? -2 : 0, end: 2, location: 'Асеновград' },
      { title: 'Бъдещ ' + noun, start: 10, end: 12, location: 'Пловдив' },
      ...Array.from({ length: 9 }, (_, index) => ({ title: 'Архив ' + (index + 1), start: -40 + index, end: -40 + index, location: 'София' })),
    ];
    for (const entry of entries) {
      const request = { operation: 'create', title: entry.title, location: entry.location,
        ...(scope === 'camps' ? { startDate: date(entry.start), endDate: date(entry.end), campFee: 200 } : { examDate: date(entry.start) }) };
      await window.webContents.executeJavaScript(`window.localDojo.${scope}(${JSON.stringify(request)})`);
    }
    await evaluate(`document.querySelector('[aria-label="${label}"]').click()`);
    await waitFor("document.querySelectorAll('.event-directory-list strong').length === 10");
    assert.deepEqual((await titles()).slice(0, 3), ['Бъдещ ' + noun, 'Текущ ' + noun, 'Минал ' + noun]);
    await choose('Подредба', 'asc');
    await waitFor("document.querySelector('.event-directory-list strong')?.textContent === 'Архив 1'");
    await choose('Подредба', 'desc');
    await waitFor(`document.querySelector('.event-directory-list strong')?.textContent === ${JSON.stringify('Бъдещ ' + noun)}`);
    await evaluate("document.querySelector('[aria-label=\"Следваща страница\"]').click()");
    await waitFor("document.querySelectorAll('.event-directory-list strong').length === 2");
    await choose('Период', 'upcoming');
    await waitFor(`document.querySelector('.event-directory-list strong')?.textContent === ${JSON.stringify('Бъдещ ' + noun)}`);
    assert.deepEqual(await titles(), ['Бъдещ ' + noun, 'Текущ ' + noun]);
    await choose('Период', 'past');
    await waitFor("document.querySelectorAll('.event-directory-list strong').length === 10");
    assert.equal((await titles()).includes('Текущ ' + noun), false);
    await choose('Период', 'all');
    await fill({ [await fieldId('От')]: date(0), [await fieldId('До')]: date(0) });
    await waitFor("document.querySelectorAll('.event-directory-list strong').length === 1");
    assert.deepEqual(await titles(), ['Текущ ' + noun]);
    const range = await evaluate("[...document.querySelectorAll('.tournament-toolbar input[type=date]')].map(input => ({min: input.min, max: input.max}))");
    assert.equal(range[0].max, date(0));
    assert.equal(range[1].min, date(0));
    await fill({ [await fieldId('От')]: '', [await fieldId('До')]: '', [await fieldId('Търси ' + label.toLocaleLowerCase('bg-BG'))]: 'пЛоВдИв' });
    await waitFor(`document.querySelector('.event-directory-list strong')?.textContent === ${JSON.stringify('Бъдещ ' + noun)}`);
    assert.equal((await titles()).length, 1);
    await fill({ [await fieldId('Търси ' + label.toLocaleLowerCase('bg-BG'))]: 'няма такова събитие' });
    await waitFor("document.querySelector('.tournament-directory .empty-card') !== null");
    await click('Изчисти филтрите');
    await waitFor("document.querySelectorAll('.event-directory-list strong').length === 10");
    for (const width of [375, 768, 1280, 1536]) {
      window.setContentSize(width, 900);
      for (const view of ['grid', 'list']) {
        await choose('Изглед', view);
        await waitFor(`document.querySelector('.event-directory-list').classList.contains('is-list') === ${view === 'list'}`);
        const overflow = await evaluate(`({width: innerWidth, scroll: document.documentElement.scrollWidth,
          elements: [...document.querySelectorAll('.tournament-directory *')].filter(node => node.getBoundingClientRect().right > innerWidth)
            .slice(0, 8).map(node => ({tag: node.tagName, class: node.className, text: node.textContent.slice(0, 60), right: node.getBoundingClientRect().right}))})`);
        assert.ok(overflow.scroll <= overflow.width, `${label} ${view} overflow at ${width}: ${JSON.stringify(overflow.elements)}`);
        const layout = await evaluate(`(() => {
          document.body.style.overflowX = 'hidden';
          const inputs = [...document.querySelectorAll('.tournament-toolbar input')];
          return {
            fieldsFit: inputs.every(input => { const b = input.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; }),
            touchTargets: inputs.every(input => input.getBoundingClientRect().height >= 44),
            readable: inputs.every(input => parseFloat(getComputedStyle(input).fontSize) >= 14),
            arrows: [...document.querySelectorAll('.app-select-chevron')].every(arrow => {
              const a = arrow.getBoundingClientRect(), input = arrow.previousElementSibling.getBoundingClientRect();
              return Math.abs(a.top + a.height / 2 - input.top - input.height / 2) < 1 && Math.abs(input.right - a.left - a.width / 2 - 20) < 1;
            }),
          };
        })()`);
        assert.ok(layout.fieldsFit, `${label} fields clipped at ${width}`);
        assert.ok(layout.touchTargets, `${label} touch targets at ${width}`);
        if (width === 375) assert.ok(layout.readable, `${label} mobile text at ${width}`);
        assert.ok(layout.arrows, `${label} chevron alignment at ${width}`);
      }
    }
    await evaluate("document.querySelector('.event-directory-list button').click()");
    await waitFor("document.querySelector('.planning-header') !== null");
  }
  console.log('PASS camp/exam filters: periods, inclusive ranges, ongoing camps, sorting, search, reset, pagination, views, opening events and centered chevrons at four widths.');
};
