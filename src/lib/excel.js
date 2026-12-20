// Builds the printable Excel version of a month: dates down the side, staff across the top,
// events on the right, shift times and lunch order underneath. Landscape, one page wide.
import { isRequested, weekKey } from './rules.js'
import { DOW, MON, byDay, code, hasShifts, info, kind, monthName, pd, stationList, stationOf, working, eventLeads, eventsText } from './schedule.js'

const C = {
  ink: 'FF1D211F', mut: 'FF6B736E', line: 'FFD9DDDA', head: 'FFEDF5F0', headInk: 'FF2D5C44',
  open: 'FFFBF3E0', openInk: 'FF7A5B17', close: 'FFE8F3EC', closeInk: 'FF2F6146', weekend: 'FFF3F4F3',
  mid: 'FFEAF0FA', midInk: 'FF33507E',
}
const kfill = { open: C.open, mid: C.mid, close: C.close }
const kink = { open: C.openInk, mid: C.midInk, close: C.closeInk }
const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })
const thin = { style: 'thin', color: { argb: C.line } }
const box = { top: thin, left: thin, bottom: thin, right: thin }

// off = approvedOff(reqs, dayReqs) from rules.js: cells that came from a request get a black border.
// edgeDays = the other month's days in this month's first/last week; shown in gray (read only in the app).
// showCover = list shifts needing cover in the Events column (managers' downloads only).
export function buildWorkbook(ExcelJS, { month, days, gridStaff, types, off, edgeDays = [], showCover = false }) {
  const prevEdge = edgeDays.filter((e) => e.date < days[0]?.date).map((e) => ({ ...e, edge: true }))
  const nextEdge = edgeDays.filter((e) => e.date > days[days.length - 1]?.date).map((e) => ({ ...e, edge: true }))
  const rowsAll = [...prevEdge, ...days, ...nextEdge].sort((a, b) => a.date.localeCompare(b.date))
  const GRAY = 'FFE9EBEE', GRAY_INK = 'FF6B7280'
  const asked = [] // [row, col] of cells from a request
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Pro Shop Schedule'
  const nCols = gridStaff.length + 3 // Date, Day, staff..., Events
  const ws = wb.addWorksheet(monthName(month), {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 3, showGridLines: false }],
    pageSetup: {
      // One page wide and one page tall: the whole month prints on a single sheet.
      paperSize: 1, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1,
      horizontalCentered: true, printTitlesRow: '3:3',
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
    headerFooter: { oddFooter: `&L${monthName(month)}&RPage &P of &N` },
  })
  ws.columns = [{ width: 8 }, { width: 6 }, ...gridStaff.map(() => ({ width: 10 })), { width: 30 }]

  const o = types.find((t) => t.kind === 'open'), m = types.find((t) => t.kind === 'mid'), c = types.find((t) => t.kind === 'close')
  ws.mergeCells(1, 1, 1, nCols)
  Object.assign(ws.getCell(1, 1), { value: `Pro Shop Schedule · ${monthName(month)}`, font: { bold: true, size: 18, color: { argb: C.ink } } })
  ws.getRow(1).height = 28
  ws.mergeCells(2, 1, 2, nCols)
  Object.assign(ws.getCell(2, 1), {
    value: [o && `Opens ${o.start_time}–${o.end_time}`, m && `Mids ${m.start_time}–${m.end_time}`, c && `Closes ${c.start_time}–${c.end_time}`, ...types.filter((t) => t.lead).map((t) => `${t.label}: ${t.lead.toLowerCase()}`), 'Lunch times below'].filter(Boolean).join('   ·   '),
    font: { size: 11, color: { argb: C.mut } },
  })
  ws.getRow(2).height = 20

  const head = ws.getRow(3)
  ;['Date', 'Day', ...gridStaff, 'Events'].forEach((v, i) => {
    Object.assign(head.getCell(i + 1), {
      value: v, font: { bold: true, size: 11, color: { argb: C.headInk } }, fill: fill(C.head), border: box,
      alignment: { horizontal: i === nCols - 1 ? 'left' : 'center', vertical: 'middle' },
    })
  })
  head.height = 22

  let r = 4
  rowsAll.forEach((d, di) => {
    // A shaded band row before each week, labelled with its dates (e.g. "28 DEC – 3 JAN"). Shading
    // shows in every spreadsheet app, including Numbers, which doesn't always show thick borders.
    if (di === 0 || weekKey(d.date) !== weekKey(rowsAll[di - 1].date)) {
      const a = pd(weekKey(d.date)), b = pd(weekKey(d.date)); b.setDate(b.getDate() + 6)
      const f = (x) => `${x.getDate()} ${MON[x.getMonth()].slice(0, 3).toUpperCase()}`
      ws.mergeCells(r, 1, r, nCols)
      Object.assign(ws.getCell(r, 1), {
        value: `${f(a)} – ${f(b)}`, fill: fill('FF1D3461'),
        font: { bold: true, size: 9, color: { argb: 'FFFFFFFF' } }, alignment: { horizontal: 'left', vertical: 'middle', indent: 1 },
      })
      ws.getRow(r).height = 14
      r++
    }
    const dd = pd(d.date), dow = dd.getDay(), weekend = dow === 0 || dow === 6
    const row = ws.getRow(r)
    row.height = 18
    const base = (cell, extra = {}) => Object.assign(cell, {
      border: box,
      alignment: { horizontal: 'center', vertical: 'middle' }, font: { size: 11, color: { argb: C.ink } },
      ...extra, // weekends look the same as other days
      // The other month's days: gray with gray italic text, whatever the shift.
      ...(d.edge ? { fill: fill(GRAY), font: { italic: true, size: 10, color: { argb: GRAY_INK } } } : {}),
    })
    base(row.getCell(1), { value: `${MON[dd.getMonth()].slice(0, 3)} ${dd.getDate()}`, font: { bold: true, size: 11, color: { argb: C.ink } } })
    base(row.getCell(2), { value: DOW[dow] })

    if (d.closed || !hasShifts(d)) {
      ws.mergeCells(r, 3, r, gridStaff.length + 2)
      base(row.getCell(3), { value: d.banner || 'Closed', font: { italic: true, bold: true, size: 11, color: { argb: C.mut } } })
    } else {
      const evLead = d.edge ? {} : eventLeads(d)
      gridStaff.forEach((n, i) => {
        const l = (d.shifts || {})[n] || 'OFF', k = kind(l)
        if (off && !d.edge && isRequested(off, d.date, n, l)) asked.push([r, i + 3])
        base(row.getCell(i + 3), evLead[n]
          // Event lead for the day: red text on light red, as in the app.
          ? { value: working(l) ? l : 'OFF', fill: fill('FFFEE2E2'), font: { bold: true, size: 11, color: { argb: 'FFB91C1C' } } }
          : working(l)
            ? { value: l, fill: fill(kfill[k]), font: { bold: true, size: 11, color: { argb: kink[k] } } }
            : { value: 'OFF', font: { size: 10, color: { argb: 'FFA6ADA9' } } })
      })
    }
    const ev = [...(eventsText(d) ? [eventsText(d)] : []), ...(showCover && (d.unfilled || []).length ? [`Needs cover: ${d.unfilled.join(', ')}`] : [])].join(' · ')
    base(row.getCell(nCols), { value: ev, alignment: { horizontal: 'left', vertical: 'middle', wrapText: true }, font: { size: 10, color: { argb: C.ink } } })
    if (ev.length > 34) row.height = 28
    r++
  })

  // Black border around cells that came from a request (as in the app). Neighbouring cells get the same
  // thick edge on their shared side, so the box shows in Excel, Numbers and Google Sheets alike.
  const thick = { style: 'thick', color: { argb: 'FF111111' } }
  for (const [rr, cc] of asked) {
    const cell = ws.getCell(rr, cc)
    cell.border = { top: thick, left: thick, bottom: thick, right: thick }
    const side = (r2, c2, edge) => { const x = ws.getCell(r2, c2); x.border = { ...(x.border || {}), [edge]: thick } }
    side(rr, cc - 1, 'right'); side(rr, cc + 1, 'left'); if (rr > 4) side(rr - 1, cc, 'bottom'); side(rr + 1, cc, 'top')
  }

  // Shift times and lunch order, under the grid, laid out sideways so it stays on the same page.
  r += 1
  const sorted = byDay(types)
  const legend = [['Shift', (t) => t.label], ['Hours', (t) => `${info(types, t.label).start}–${info(types, t.label).end}`], ['Lunch', (t) => t.lunch || '—']]
  legend.forEach(([label, val], li) => {
    ws.mergeCells(r, 1, r, 2)
    Object.assign(ws.getCell(r, 1), { value: label, font: { bold: true, color: { argb: C.headInk } }, fill: fill(C.head), border: box, alignment: { horizontal: 'center', vertical: 'middle' } })
    sorted.forEach((t, i) => {
      const k = t.kind
      Object.assign(ws.getCell(r, i + 3), {
        value: val(t), border: box, alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
        font: li === 0 ? { bold: true, color: { argb: kink[k] } } : { size: li === 1 ? 9 : 11, color: { argb: C.ink } },
        ...(li === 0 ? { fill: fill(kfill[k]) } : {}),
      })
    })
    ws.getRow(r).height = li === 1 ? 28 : 20
    r++
  })
  // Explain the black boxes in the header line, so the sheet still prints on one page.
  if (asked.length) ws.getCell(2, 1).value = `${ws.getCell(2, 1).value}   ·   Black box = from a request`
  if (prevEdge.length || nextEdge.length) ws.getCell(2, 1).value = `${ws.getCell(2, 1).value}   ·   Gray = other month`
  if (days.some((d) => Object.keys(eventLeads(d)).length)) ws.getCell(2, 1).value = `${ws.getCell(2, 1).value}   ·   Red = event lead`
  stationsSheet(wb, { month, days, types })
  return wb
}

// Second tab: who is at each station each day, before lunch → after lunch.
function stationsSheet(wb, { month, days, types }) {
  const list = stationList(types)
  if (!list.length) return
  const nCols = list.length + 2
  const ws = wb.addWorksheet('Stations', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 3, showGridLines: false }],
    pageSetup: {
      paperSize: 1, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, printTitlesRow: '3:3',
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
    headerFooter: { oddFooter: `&L${monthName(month)} · Stations&RPage &P of &N` },
  })
  const W = 22 // column width in characters
  ws.columns = [{ width: 8 }, { width: 6 }, ...list.map(() => ({ width: W }))]
  ws.mergeCells(1, 1, 1, nCols)
  Object.assign(ws.getCell(1, 1), { value: `Stations · ${monthName(month)}`, font: { bold: true, size: 18, color: { argb: C.ink } } })
  ws.getRow(1).height = 28
  ws.mergeCells(2, 1, 2, nCols)
  Object.assign(ws.getCell(2, 1), { value: 'Each box: before lunch → after lunch. Shift numbers in brackets.', font: { size: 11, color: { argb: C.mut } } })
  const head = ws.getRow(3)
  ;['Date', 'Day', ...list].forEach((v, i) => Object.assign(head.getCell(i + 1), {
    value: v, font: { bold: true, size: 11, color: { argb: C.headInk } }, fill: fill(C.head), border: box,
    alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
  }))
  head.height = 30

  let r = 4
  for (const d of days) {
    const dd = pd(d.date), dow = dd.getDay(), weekend = dow === 0 || dow === 6
    const row = ws.getRow(r)
    row.height = 30
    const base = (cell, extra = {}) => Object.assign(cell, {
      border: { ...box, ...(dow === 0 ? { bottom: { style: 'medium', color: { argb: C.mut } } } : {}) },
      alignment: { horizontal: 'center', vertical: 'middle', wrapText: true }, font: { size: 9, color: { argb: C.ink } },
      ...extra, // weekends look the same as other days
    })
    base(row.getCell(1), { value: `${MON[dd.getMonth()].slice(0, 3)} ${dd.getDate()}`, font: { bold: true, size: 11, color: { argb: C.ink } } })
    base(row.getCell(2), { value: DOW[dow], font: { size: 11, color: { argb: C.ink } } })
    if (d.closed || !hasShifts(d)) {
      ws.mergeCells(r, 3, r, nCols)
      base(row.getCell(3), { value: d.banner || 'Closed', font: { italic: true, bold: true, size: 11, color: { argb: C.mut } } })
    } else {
      const am = {}, pm = {}
      for (const [n, l] of Object.entries(d.shifts || {})) {
        if (!working(l)) continue
        const s = stationOf(types, d, l), tag = `${n} (${code(l)})`
        if (s.am) (am[s.am] = am[s.am] || []).push(tag)
        if (s.pm) (pm[s.pm] = pm[s.pm] || []).push(tag)
      }
      // One name per line, so a box with two people stays readable; the row grows to fit.
      let lines = 2
      list.forEach((s, i) => {
        const a = am[s] || [], b = pm[s] || []
        lines = Math.max(lines, Math.max(a.length, 1) + Math.max(b.length, 1))
        base(row.getCell(i + 3), { value: `${a.join('\n') || '—'}\n→ ${b.join('\n→ ') || '—'}` })
      })
      row.height = lines * 12 + 6
    }
    r++
  }
}

// Reload the page once when a newer version of the app has replaced the files this page was opened with.
// Returns false if it already reloaded in the last minute (so a real network problem doesn't loop).
let reloading = false
export function reloadForUpdate() {
  if (reloading) return true
  try {
    const last = +sessionStorage.getItem('proshop-reloaded') || 0
    if (Date.now() - last < 60000) return false
    sessionStorage.setItem('proshop-reloaded', String(Date.now()))
  } catch { /* storage blocked: reload anyway */ }
  reloading = true
  setTimeout(() => window.location.reload(), 1500)
  return true
}

export async function downloadExcel(data) {
  // Loaded only when someone downloads. If the app was updated since this page opened, the old file
  // is gone: reload once to get the new version (the person just taps Download again).
  let ExcelJS
  try { ({ default: ExcelJS } = await import('exceljs')) } catch (e) {
    if (reloadForUpdate()) throw new Error('The app was just updated. Reloading the page; then tap Download again.')
    throw new Error(`Couldn't load the Excel tool. Check the connection and try again. (${e.message})`)
  }
  const buf = await buildWorkbook(ExcelJS, data).xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url; a.download = `Pro Shop Schedule - ${monthName(data.month)}.xlsx`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
