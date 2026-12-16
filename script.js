// `leagueData` is loaded from `league-data.json` at runtime. This keeps the data separate from the UI code.
let leagueData = null; // currently-selected season data (object with teams[])
let seasons = {};
let playerPhotos = {}; // player name -> small photo path, from league-data.json
let currentSeasonKey = null;

async function loadLeagueData(){
  try{
    const res = await fetch('./league-data.json', {cache: 'no-cache'});
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    // support both formats: { teams: [...] } and { seasons: { 'YYYY-YYYY': { teams: [...] } } }
    playerPhotos = json.playerPhotos || {};
    if(json.seasons){
      seasons = json.seasons;
    }else if(json.teams){
      seasons = { '2025-2026': { teams: json.teams } };
    }else{
      seasons = {};
    }
  }catch(err){
    console.error('Failed to load league-data.json:', err);
    seasons = {};
    const tbody = document.querySelector('#standings-table tbody');
    if(tbody) tbody.innerHTML = '<tr><td colspan="10">Unable to load league data. See console for details.</td></tr>';
  }
}

// Derive additional computed stats
function computePts(team){
  return team.w*2 + team.otl; // standard 2 for win, 1 for OT loss
}

function renderStandings(){
  const tbody = document.querySelector('#standings-table tbody');
  tbody.innerHTML = '';
  const teams = leagueData.teams.map(t=>({
    ...t,
    pts: computePts(t),
    gd: t.gf - t.ga
  })).sort((a,b)=>b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);
  teams.forEach((t,i)=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${i+1}</td>
      <td>${t.name}${t.champion? ' <img src="icons/trophy.png" class="trophy" alt="Champs">':''}</td>
      <td>${t.gp}</td>
      <td>${t.w}</td>
      <td>${t.l}</td>
      <td>${t.otl}</td>
      <td>${t.pts}</td>
      <td>${t.gf}</td>
      <td>${t.ga}</td>
      <td>${t.gd}</td>
    `;
    tbody.appendChild(tr);
  });
}

function flattenPlayers(){
  const list = [];
  (leagueData.teams || []).forEach(team=>{
    (team.players || []).forEach(p=>{
      if(p.goalie) return; // goalies are excluded from skater leaderboards
      list.push({team:team.name, name:p.name, g:p.g, a:p.a, pts:(p.g+p.a), captain:p.captain});
    });
  });
  return list;
}

function renderLeaders(){
  const players = flattenPlayers();
  const byGoals = [...players].sort((a,b)=>b.g - a.g).slice(0,10);
  const byAssists = [...players].sort((a,b)=>b.a - a.a).slice(0,10);
  const byPoints = [...players].sort((a,b)=>b.pts - a.pts).slice(0,10);

  const gEl = document.getElementById('goals-leaders');
  const aEl = document.getElementById('assists-leaders');
  const pEl = document.getElementById('points-leaders');
  gEl.innerHTML = ''; aEl.innerHTML = ''; pEl.innerHTML = '';

  byGoals.forEach(p=>{ const li = document.createElement('li'); li.innerHTML = `${playerLink(p.name)}${p.captain? ' <img src="icons/captain.png" class="captain" alt="Captain">':''} — ${p.team} (${p.g}G ${p.a}A)`; gEl.appendChild(li);});
  byAssists.forEach(p=>{ const li = document.createElement('li'); li.innerHTML = `${playerLink(p.name)}${p.captain? ' <img src="icons/captain.png" class="captain" alt="Captain">':''} — ${p.team} (${p.a}A ${p.g}G)`; aEl.appendChild(li);});
  byPoints.forEach(p=>{ const li = document.createElement('li'); li.innerHTML = `${playerLink(p.name)}${p.captain? ' <img src="icons/captain.png" class="captain" alt="Captain">':''} — ${p.team} (${p.pts} Pts)`; pEl.appendChild(li);});
}

// Goals against average from team totals: one goal is removed for each overtime loss.
// Every team game is credited to the team's listed goalie (subs are not tracked).
function teamGAA(team){
  if(!team.gp || team.ga == null) return null;
  return Math.max(0, team.ga - (team.otl || 0)) / team.gp;
}

function renderTeams(){
  const grid = document.getElementById('teams-grid');
  grid.innerHTML = '';
  (leagueData.teams || []).forEach(t=>{
    const div = document.createElement('div');
    div.className = 'team-card card';
    div.innerHTML = `
      <h4>${t.name} ${t.champion? '<img src="icons/trophy.png" class="trophy" alt="Champs">':''} <span class="small-muted">(${t.id})</span></h4>
      <p class="small-muted">GP: ${t.gp} • W-L-OTL: ${t.w}-${t.l}-${t.otl} • PTS: ${computePts(t)}</p>
      <p class="small-muted">GF: ${t.gf} • GA: ${t.ga} • GD: ${t.gf - t.ga}</p>
      <details>
        <summary>Player Stats</summary>
        <ul>${[...t.players].sort((a,b)=>(a.goalie?1:0)-(b.goalie?1:0) || (b.g+b.a)-(a.g+a.a) || b.g-a.g).map(p=>`<li>${playerLink(p.name)}${p.captain? ' <img src="icons/captain.png" class="captain" alt="Captain">':''}${p.goalie? ' <span class="goalie-tag">(G)</span>':` — ${p.g}G ${p.a}A (${p.g+p.a} Pts)`}</li>`).join('')}</ul>
      </details>
    `;
    grid.appendChild(div);
  });
}

function renderSchedule(){
  const section = document.getElementById('schedule');
  if(!section) return;
  const sched = leagueData.schedule;
  // hide the section for seasons that have no schedule
  if(!sched || !sched.weeks || sched.weeks.length === 0){
    section.style.display = 'none';
    return;
  }
  section.style.display = '';
  const noteEl = document.getElementById('schedule-note');
  if(noteEl) noteEl.textContent = sched.note || '';
  const times = sched.times || [];
  const headRow = document.querySelector('#schedule-table thead tr');
  headRow.innerHTML = '<th>Date</th>' + times.map(t=>`<th>${t}</th>`).join('');
  const tbody = document.querySelector('#schedule-table tbody');
  tbody.innerHTML = '';
  sched.weeks.forEach(w=>{
    const tr = document.createElement('tr');
    const cells = (w.games || []).map(g=>{
      if(!g) return '<td></td>';
      if(typeof g === 'string') return `<td>${g}</td>`;
      // game object with a recorded result
      const label = g.winner
        ? g.teams.split(' vs ').map(t=> t === g.winner ? `<strong>${t}</strong>` : t).join(' vs ')
        : g.teams;
      const score = g.score ? `<div class="sched-score">${g.score}${g.ot? ' (OT)':''}${g.so? ' (SO)':''}</div>` : '';
      return `<td class="sched-played">${label}${score}</td>`;
    }).join('');
    tr.innerHTML = `<td class="sched-date">${w.date}</td>${cells}`;
    tbody.appendChild(tr);
  });
}

// Player career popup
function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function playerLink(name){
  return `<button type="button" class="player-link" data-player="${escapeHtml(name)}">${escapeHtml(name)}</button>`;
}

// every season the player appears in, newest first
function playerHistory(name){
  const rows = [];
  Object.keys(seasons).sort().reverse().forEach(key=>{
    (seasons[key].teams || []).forEach(team=>{
      (team.players || []).forEach(p=>{
        if(p.name === name) rows.push({season:key, team:team.name, champion:team.champion, gaa:teamGAA(team), ...p});
      });
    });
  });
  return rows;
}

function showPlayer(name){
  const dialog = document.getElementById('player-dialog');
  const rows = playerHistory(name);
  const skaterRows = rows.filter(r=>!r.goalie);
  const tg = skaterRows.reduce((s,r)=>s+r.g, 0);
  const ta = skaterRows.reduce((s,r)=>s+r.a, 0);
  document.getElementById('player-dialog-name').textContent = name;
  const photo = document.getElementById('player-dialog-photo');
  if(playerPhotos[name]){
    photo.src = playerPhotos[name];
    photo.alt = `Photo of ${name}`;
    photo.hidden = false;
  }else{
    photo.hidden = true;
    photo.removeAttribute('src');
  }
  document.getElementById('player-dialog-summary').textContent =
    `${rows.length} season${rows.length===1?'':'s'}` + (skaterRows.length ? ` • ${tg}G ${ta}A • ${tg+ta} Pts career` : '');
  document.querySelector('#player-dialog-table tbody').innerHTML = rows.map(r=>`
    <tr>
      <td>${r.season}</td>
      <td>${escapeHtml(r.team)}${r.champion? ' <img src="icons/trophy.png" class="trophy" alt="Champs">':''}${r.captain? ' <img src="icons/captain.png" class="captain" alt="Captain">':''}</td>
      ${r.goalie ? `<td colspan="3"><span class="goalie-tag">Goalie</span>${r.gaa != null ? ` &middot; ${r.gaa.toFixed(2)} GAA*` : ''}</td>` : `<td>${r.g}</td><td>${r.a}</td><td>${r.g+r.a}</td>`}
    </tr>`).join('');
  document.querySelector('#player-dialog-table tfoot').innerHTML = skaterRows.length > 1
    ? `<tr><td colspan="2">Career</td><td>${tg}</td><td>${ta}</td><td>${tg+ta}</td></tr>` : '';
  document.getElementById('player-dialog-note').hidden = !rows.some(r=>r.goalie && r.gaa != null);
  dialog.showModal();
}

// Top 20 single-season point totals across every season (skaters only)
function allTimeLeaders(limit = 20){
  const rows = [];
  Object.keys(seasons).forEach(key=>{
    (seasons[key].teams || []).forEach(team=>{
      (team.players || []).forEach(p=>{
        if(p.goalie) return;
        const g = p.g || 0, a = p.a || 0;
        rows.push({name:p.name, season:key, team:team.name, g, a, pts:g + a});
      });
    });
  });
  return rows
    .sort((a,b)=>b.pts - a.pts || b.g - a.g || a.season.localeCompare(b.season))
    .slice(0, limit);
}

// Top 20 career point totals: every skater season added up by player name
function careerLeaders(limit = 20){
  const totals = new Map();
  Object.keys(seasons).forEach(key=>{
    (seasons[key].teams || []).forEach(team=>{
      (team.players || []).forEach(p=>{
        if(p.goalie) return;
        const t = totals.get(p.name) || {name:p.name, g:0, a:0, seasons:new Set(), teams:new Set()};
        t.g += p.g || 0; t.a += p.a || 0;
        t.seasons.add(key); t.teams.add(team.name);
        totals.set(p.name, t);
      });
    });
  });
  return [...totals.values()]
    .map(t=>({...t, pts:t.g + t.a}))
    .sort((a,b)=>b.pts - a.pts || b.g - a.g || a.name.localeCompare(b.name))
    .slice(0, limit);
}

function showAllTime(mode = 'season'){
  const career = mode === 'career';
  const rows = career ? careerLeaders(20) : allTimeLeaders(20);
  const keys = Object.keys(seasons).sort();
  const span = keys.length ? `${keys[0]} through ${keys[keys.length-1]}` : '';
  document.getElementById('alltime-summary').textContent = !keys.length ? 'No season data loaded'
    : career ? `Most career points, ${span}` : `Most points in a single season, ${span}`;
  document.querySelectorAll('.alltime-tab').forEach(b=>b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
  let rank = 0;
  document.querySelector('#alltime-table tbody').innerHTML = rows.map((r,i)=>{
    // seasons tied on points share a rank
    if(i === 0 || r.pts !== rows[i-1].pts) rank = i + 1;
    return `<tr>
      <td>${rank}</td>
      <td>${playerLink(r.name)}<div class="alltime-meta">${career
        ? `${r.seasons.size} season${r.seasons.size===1?'':'s'} &middot; ${[...r.teams].map(escapeHtml).join(', ')}`
        : `${r.season} &middot; ${escapeHtml(r.team)}`}</div></td>
      <td>${r.g}</td><td>${r.a}</td><td><strong>${r.pts}</strong></td>
    </tr>`;
  }).join('');
  const dialog = document.getElementById('alltime-dialog');
  if(!dialog.open) dialog.showModal();
}

// Game-by-game results for the latest week that has scoring details ("box") in the newest season
function latestResultsWeek(){
  const key = Object.keys(seasons).sort().pop();
  const sched = key && seasons[key].schedule;
  if(!sched || !sched.weeks) return null;
  const weeks = sched.weeks.filter(w=>(w.games || []).some(g=>g && g.box));
  return weeks.length ? {season:seasons[key], sched, week:weeks[weeks.length-1]} : null;
}

function showResults(){
  const found = latestResultsWeek();
  if(!found) return;
  const {season, sched, week} = found;
  const teamName = id=>(season.teams.find(t=>t.id === id) || {name:id}).name;
  document.getElementById('results-title').textContent = `${week.label || 'Week'} Results`;
  document.getElementById('results-summary').textContent = week.date;
  document.getElementById('results-body').innerHTML = week.games.map((g,i)=>{
    if(!g || !g.box) return '';
    const goals = g.score.split('-');
    const winIdx = g.teams.split(' vs ').indexOf(g.winner);
    const extra = g.ot ? ' (OT)' : g.so ? ' (SO)' : '';
    const sides = g.box.map((b,j)=>{
      const players = [...b.players].sort((x,y)=>(y[1]+y[2])-(x[1]+x[2]) || y[1]-x[1]);
      const list = players.map(([name,gl,a,tag])=>{
        const who = tag === 'sub' ? `<span>${escapeHtml(name)} <span class="small-muted">(sub)</span></span>` : playerLink(name);
        const line = [gl ? `${gl}G` : '', a ? `${a}A` : ''].filter(Boolean).join(' ');
        return `<li>${who} <span class="result-line">${line}</span></li>`;
      }).join('');
      return `<div class="result-team${j === winIdx ? ' result-team--win' : ''}">
        <div class="result-team-head"><span>${escapeHtml(teamName(b.team))}</span><span class="result-goals">${goals[j]}</span></div>
        <ul>${list || '<li class="small-muted">No scoring</li>'}</ul>
        ${b.note ? `<p class="small-muted result-note">${escapeHtml(b.note)}</p>` : ''}
      </div>`;
    }).join('');
    return `<section class="result-game card">
      <p class="headline-kicker">${sched.times && sched.times[i] ? sched.times[i] : ''}${extra ? ` &middot; Final${extra}` : ' &middot; Final'}</p>
      <div class="result-teams">${sides}</div>
    </section>`;
  }).join('');
  const dialog = document.getElementById('results-dialog');
  if(!dialog.open) dialog.showModal();
}

document.addEventListener('click', e=>{
  if(e.target.closest('#results-link')){ showResults(); return; }
  if(e.target.closest('#alltime-link')){ showAllTime('season'); return; }
  const tab = e.target.closest('.alltime-tab');
  if(tab){ showAllTime(tab.dataset.mode); return; }
  const link = e.target.closest('.player-link');
  if(link){ showPlayer(link.dataset.player); return; }
  // close a dialog via its close button or a click on its backdrop
  const close = e.target.closest('.dialog-close');
  if(close){ close.closest('dialog').close(); return; }
  if(e.target.tagName === 'DIALOG') e.target.close();
});

// Initialize
document.addEventListener('DOMContentLoaded', async ()=>{
  await loadLeagueData();
  const resultsWeek = latestResultsWeek();
  const resultsLink = document.getElementById('results-link');
  if(resultsWeek && resultsLink){
    resultsLink.innerHTML = `${escapeHtml(resultsWeek.week.label || 'Week')} Results &rarr;`;
    resultsLink.hidden = false;
  }
  const select = document.getElementById('season-select');
  if(!select) return;
  // populate season dropdown
  let keys = Object.keys(seasons);
  // fallback keys so the select isn't empty if JSON failed to load
  if(keys.length === 0){
    keys = ['2025-2026','2024-2025'];
    // ensure seasons has entries for the fallback keys
    keys.forEach(k=>{ if(!seasons[k]) seasons[k] = { teams: [] }; });
    const tbody = document.querySelector('#standings-table tbody');
    if(tbody) tbody.innerHTML = '<tr><td colspan="10">No season data found; showing empty seasons.</td></tr>';
    // continue to build the select so user can switch
  }
  // choose default season
  const preferred = keys.includes('2026-2027') ? '2026-2027' : keys[0];
  // build options
  keys.forEach(k=>{
    const opt = document.createElement('option');
    opt.value = k; opt.textContent = k;
    if(k === preferred) opt.selected = true;
    select.appendChild(opt);
  });
  function applySeason(key){
    currentSeasonKey = key;
    leagueData = seasons[key] || { teams: [] };
    const h = document.querySelector('#standings h2');
    if(h) h.textContent = `Standings ${key}`;
    renderStandings();
    renderLeaders();
    renderTeams();
    renderSchedule();
  }
  select.addEventListener('change', (e)=> applySeason(e.target.value));
  applySeason(preferred);
});