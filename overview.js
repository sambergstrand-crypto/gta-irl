// Cash, Health and Stats share the Character header. Existing app handlers own health writes.
function overviewBody(tab){
  if(tab==="stats")return statsOverview();
  return tab==="cash" ? cashOverview() : healthOverview();
}

function overviewDate(day){
  return hValidDay(day) ? new Date(day+"T12:00:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"}) : "";
}

// Decorative banknote engraving. Progress bars below are the only financial graphics to use data.
function noteArt(){
  return `<svg class="ov-note" aria-hidden="true" viewBox="0 0 210 165">
    <defs>
      <linearGradient id="ov-print" x1="0" y1="0" x2=".9" y2="1">
        <stop stop-color="#beffe3"/><stop offset="1" stop-color="#43ad99"/>
      </linearGradient>
      <pattern id="ov-stripe" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 0V5" stroke="#143e40" stroke-width="2" opacity=".26"/>
      </pattern>
      <g id="ov-bill">
        <rect width="174" height="86" rx="5" fill="url(#ov-print)" stroke="#142b32" stroke-width="2"/>
        <path d="M17 7H157a10 10 0 0 0 10 10v52a10 10 0 0 0-10 10H17A10 10 0 0 0 7 69V17A10 10 0 0 0 17 7Z" fill="url(#ov-stripe)" stroke="#245455" stroke-width="2"/>
        <g fill="#235355"><circle cx="25" cy="43" r="5"/><circle cx="149" cy="43" r="5"/></g>
        <g transform="translate(87 43)" stroke="#215453" fill="none">
          ${Array.from({length:18},(_,i)=>`<ellipse rx="36" ry="18" transform="rotate(${10*i})"/>`).join("")}
          <circle r="24" fill="#15393e" stroke="#9bf3cb" stroke-width="2"/>
          <path d="M8-8C6-15-9-14-9-6S9-2 9 6  -6 15-9 8M0-17V17" stroke="#9bf3cb" stroke-width="4" stroke-linecap="round"/>
        </g>
      </g>
    </defs>
    <use href="#ov-bill" transform="translate(30 44) rotate(6 87 43)" opacity=".46"/>
    <use href="#ov-bill" transform="translate(20 36) rotate(-8 87 43)" opacity=".75"/>
    <use href="#ov-bill" transform="translate(8 31) rotate(-24 87 43)"/>
  </svg>`;
}

function cashOverview(){
  const money=MONEY;
  const balance=money ? money.netWorth : DATA.savings;
  const goal=money ? money.netWorthGoal : DATA.savingsGoal;
  const left=money ? bLeft() : DATA.cash;
  const budget=money ? money.weekBudget : DATA.cashGoal;
  const amount=n=>(n<0?"−":"")+cash(Math.abs(n));
  const total=amount(balance);
  const bar=f=>`<div class="ov-track" aria-hidden="true"><i style="width:${clamp01(f)*100}%"></i></div>`;
  // Live labels were already escaped by cleanMoney. Demo labels are plain strings.
  const rows=money ? [...money.transactions].sort((a,b)=>b.date.localeCompare(a.date))
    .map(t=>[t.label,(t.amount>0?"+":"")+amount(t.amount),overviewDate(t.date)])
    : DATA.transactions.map(([label,value])=>[esc(label),value,""]);
  const stamp=money ? (money.updated?"Updated "+ago(money.updated):"") : "Sample data";
  return `<div class="ov-spread">
    <section class="ov-feature ov-money">
      <div class="ov-amount">
        ${noteArt()}
        <div class="ov-kicker">${money?"Net worth":"Savings"}</div>
        <strong style="--digits:${total.length}">${total}</strong>
        <div class="ov-pair"><span>Goal &nbsp;${cash(goal)}</span><b>${Math.round(clamp01(balance/goal)*100)}%</b></div>
        ${bar(balance/goal)}
      </div>
      <div class="ov-budget${left<0?" ov-over":""}">
        <h2>${money?"Weekly budget":"Cash"}</h2>
        <div class="ov-pair"><b>${cash(Math.abs(left))} ${money?(left<0?"over":"left"):""}</b><span>${money?"of":"Goal"} ${cash(budget)}</span></div>
        ${bar(money?bFrac():left/budget)}
        ${money?`<p>${cash(money.weekSpent)} spent${overviewDate(money.weekStart)?" since "+overviewDate(money.weekStart):" this week"}</p>`:""}
      </div>
    </section>
    <section class="ov-detail">
      <div class="ov-pair"><h2>Transactions</h2><span>${stamp}</span></div>
      ${rows.length?`<div class="ov-filter" role="group" aria-label="Filter transactions">
       <button data-flow="all" aria-pressed="true">All</button>
       <button data-flow="in" aria-pressed="false">Money in</button>
       <button data-flow="out" aria-pressed="false">Money out</button>
      </div>`:""}
      <div class="ov-list">
        ${rows.map(([label,value,date])=>{
          const flow=value.startsWith("+")?"in":/^[−-]/.test(value)?"out":"neutral";
          return `<div class="ov-row" data-direction="${flow}">
            <i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${flow==="neutral"?"M5 12H19":"M5 19L19 5M6 5H19V18"}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></i>
            <div>${label||"Transaction"}${date?`<small>${date}</small>`:""}</div><b>${value}</b>
          </div>`;
        }).join("")}
        <p class="ov-empty" role="status" ${rows.length?"hidden":""}>No transactions this week</p>
      </div>
    </section>
  </div>`;
}

function bindOverview(root){
  if(tab==="stats")return bindStats(root);
  const fitnessButton=root.querySelector("[data-fitness]");
  if(fitnessButton)fitnessButton.onclick=()=>selectTab("character","fitness");
  const buttons=root.querySelectorAll("[data-flow]");
  for(const btn of buttons)btn.onclick=()=>{
    const flow=btn.dataset.flow;
    for(const other of buttons)other.setAttribute("aria-pressed",other===btn);
    let count=0;
    for(const row of root.querySelectorAll("[data-direction]")){
      row.hidden=flow!=="all"&&row.dataset.direction!==flow;
      if(!row.hidden)count++;
    }
    root.querySelector(".ov-empty").hidden=count>0;
  };
}

function healthOverview(){
  const today=day0(),s=hRollover(HS,today),n=hNums(s,today);
  const vacation=hVac(s,today),line=hHealthLine(s,today);
  const stack=td2("creatine");
  const workout=(type,label,icon,need)=>{
    const count=s.log.filter(e=>e.day===today&&e.type===type).length;
    const idle=vacation?"Vacation pause":!need?"No sessions due this week":"";
    return `<div class="ov-row ov-${type}">
      <i aria-hidden="true">${IC[icon]("currentColor")}</i>
      <div>${label}<small>${idle||n[type]+" of "+need+" this week"}</small></div>
      <div class="ov-actions">
        ${count?`<button data-u="${type}" aria-label="Undo today's last ${type} workout">Undo</button>`:""}
        <button data-s="${type}" aria-label="Log ${type} workout" ${count>=3?"disabled":""}>${count>=3?"Max":"+ Log"}</button>
      </div>
    </div>`;
  };
  const goal=vacation?"Vacation pause":n.paused?"No sessions due this week":n.met?"Goal met · Level up Sunday night":n.toGo+" to go · "+n.daysLeft+(n.daysLeft===1?" day":" days")+" left";
  return `<div class="ov-spread">
    <section class="ov-feature ov-training">
      <div class="ov-pair"><h2>Weekly training</h2><span>${overviewDate(s.weekStart)} – ${overviewDate(hAdd(s.weekStart,6))}</span></div>
      <div class="ov-gauge">
        <svg aria-hidden="true" viewBox="0 0 210 210" fill="none" stroke-width="13">
          <circle cx="105" cy="105" r="101" stroke="#ffcde2" stroke-opacity=".38" stroke-width="6" stroke-dasharray="1 5" pathLength="360"/>
          <circle cx="105" cy="105" r="85" stroke="#46374e"/>
          <circle cx="105" cy="105" r="85" stroke="#ff94be" stroke-dasharray="${n.healthPct*100} 100" pathLength="100"/>
        </svg>
        <div>${IC.heart("#ff94be")}<strong>Level ${s.level}</strong><span>${vacation?"Paused":n.paused?"Level held":Math.round(n.healthPct*100)+"% complete"}</span></div>
      </div>
      <p>${goal}</p>
    </section>
    <section class="ov-detail">
      <div class="ov-pair"><h2>Today's log</h2><span>${overviewDate(today)}</span></div>
      ${workout("strength","Strength","dumbbell",n.strengthNeed)}
      ${workout("cardio","Cardio","heart",n.cardioNeed)}
      <div class="ov-row ov-stack">
        <i aria-hidden="true"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M9 3h6v2l-1 .5V10l5 8a2 2 0 0 1-1.7 3H6.7A2 2 0 0 1 5 18l5-8V5.5L9 5z"/></svg></i>
        <div>Morning stack<small>5 g creatine${stack?" · Logged":vacation?" · Paused":""}</small></div>
        <button data-st="1" aria-label="${stack?"Undo creatine":"Log creatine"}">${stack?"Undo":"+ Log"}</button>
      </div>
      <div class="ov-readings">
        <button data-fitness>Fitness <span aria-hidden="true">↗</span></button><p>${line?esc(line):"Weight and steps will appear after sync."}</p>
      </div>
    </section>
  </div>`;
}

// The gauge, selector and breakdown all read the same statInfo snapshot.
function statsOverview(){
  const colors={bolt:"#ff94be",eye:"#93f5d5",dumbbell:"#c4aaff",heart:"#86d9ff",wallet:"#ffcf82"};
  const items=STATS_UI().map(([name,icon])=>{
    const info=statInfo(name);
    return {name,icon,color:colors[icon],...info};
  });
  const current=items.find(item=>item.name===statSel)||items[0];
  return `<div class="ov-spread stats-spread">
    <section id="sdet" class="ov-feature stat-detail" style="--tone:${current.color}" aria-live="polite" aria-atomic="true">
      ${statDetail(current)}
    </section>
    <section class="ov-detail stat-list" aria-label="Choose a stat">
      <div class="ov-pair"><h2>Overview</h2><span>${overviewDate(day0())}</span></div>
      ${items.map(({name,icon,color,frac})=>`
        <button type="button" class="stat-choice" data-stat="${name}" aria-pressed="${current.name===name}" aria-controls="sdet" style="--tone:${color}">
          <span class="stat-icon" aria-hidden="true">${IC[icon]("currentColor")}</span>
          <span class="stat-name">${name}</span>
          <b>${pct(frac)}</b>
          <span class="stat-bar" aria-hidden="true"><i style="width:${clamp01(frac)*100}%"></i></span>
        </button>`).join("")}
    </section>
  </div>`;
}

function statDetail({name,icon,frac,rows,hint}){
  return `<div class="stat-meter">
    <svg class="stat-arc" viewBox="0 0 240 206" fill="none" aria-hidden="true">
      <defs><path id="stat-path" pathLength="100" d="M46.46 193.54A104 104 0 1 1 193.54 193.54"/></defs>
      <use href="#stat-path" stroke="#ffffff1f" stroke-width="13" />
      <use href="#stat-path" stroke="currentColor" stroke-width="13" stroke-dasharray="${clamp01(frac)*100} 100"/>
      <path d="M56.36 183.64A90 90 0 1 1 183.64 183.64" pathLength="100" stroke="currentColor" stroke-opacity=".65" stroke-width="5" stroke-dasharray=".35 2.15"/>
    </svg>
    <div class="stat-readout">${IC[icon]("currentColor")}<strong>${pct(frac)}</strong><h2>${name}</h2></div>
  </div>
  <div class="stat-notes">
    ${hint?`<p>${esc(hint)}</p>`:""}
    <dl>${rows.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd class="${value.startsWith("-")?"cost":""}">${esc(value)}</dd></div>`).join("")}</dl>
  </div>`;
}

function bindStats(root){
  root.onclick=event=>{
    const button=event.target.closest("[data-stat]");
    if(!button)return;
    statSel=button.dataset.stat;
    // Routine deadlines can change scores while Stats stays open.
    const scroll=root.querySelector(".stat-list").scrollTop;
    root.innerHTML=statsOverview();
    root.querySelector(".stat-list").scrollTop=scroll;
    root.scrollTop=0;
    root.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  };
}
