/**
 * CrickAnalytics - Cricket Scorekeeper & Match Analytics Dashboard
 * 
 * Features:
 * - Match state management with over-by-over tracking
 * - Real-time scoring console (Runs, Extras, Wickets, Undo)
 * - Scorecard & Fall of Wickets generation
 * - 6 Dynamic Chart.js Analytics (Run Rate, Wicket Timeline, SR, Economy, Partnerships, Progression)
 * - Auto Player of the Match (POTM) engine
 * - LocalStorage persistence & 1-Click Sample Match loader
 */

(function () {
  'use strict';

  // Storage Key
  const STORAGE_KEY = 'crickanalytics_match_v2';

  // Global Match Object Schema
  let match = {
    id: 'match_' + Date.now(),
    title: 'India vs Australia - T20 Final',
    team1: 'India',
    team2: 'Australia',
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    totalOvers: 20,
    target: null,
    
    // Live Score State
    currentScore: {
      runs: 0,
      wickets: 0,
      overs: 0,
      ballsInOver: 0,
      extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 }
    },
    
    // Currently Active Players
    striker: null, // Batsman object reference or name
    nonStriker: null,
    currentBowler: null,
    
    // Requirement 1: Over-by-Over data log
    oversData: [], // [{ over: 1, runs: 8, wickets: 0, bowler: 'Starc', cumulativeRuns: 8, cumulativeWickets: 0 }]
    
    // Requirement 1 & 3: Batsmen tracking
    batsmen: [], // [{ name: 'Rohit', runs: 45, balls: 28, fours: 5, sixes: 2, status: 'striker'|'non-striker'|'out'|'yet-to-bat', dismissal: 'c Smith b Starc', progression: [{ ball: 1, runs: 0 }, ...] }]
    
    // Requirement 1 & 3: Bowlers tracking
    bowlers: [], // [{ name: 'Starc', overs: 3.2, validBalls: 20, maidens: 0, runs: 24, wickets: 2, oversBreakdown: [{ over: 1, runs: 8, wickets: 0 }] }]
    
    // Requirement 3: Fall of Wickets & Partnerships
    fallOfWickets: [], // [{ wicketNum: 1, runs: 28, over: '2.2', batsman: 'Rohit', partnershipRuns: 28, partnershipBalls: 14 }]
    currentPartnership: { runs: 0, balls: 0, player1: null, player2: null },
    
    // Current Over Ball Pills Log
    currentOverBalls: [], // [{ label: '4', runs: 4, isWicket: false, isExtra: false }]
    
    // Full Ball-by-Ball Log for Undo
    ballLog: []
  };

  // Chart Instances Registry (for destruction before re-render)
  const chartInstances = {};

  // ==========================================================================
  // INITIALIZATION & EVENT LISTENERS
  // ==========================================================================

  document.addEventListener('DOMContentLoaded', () => {
    initApp();
  });

  function initApp() {
    loadFromLocalStorage();
    setupDefaultSquadIfEmpty();
    bindEventListeners();
    renderUI();
  }

  function setupDefaultSquadIfEmpty() {
    if (match.batsmen.length === 0) {
      match.batsmen = [
        { name: 'Rohit Sharma', runs: 0, balls: 0, fours: 0, sixes: 0, status: 'striker', dismissal: 'not out', progression: [] },
        { name: 'Yashasvi Jaiswal', runs: 0, balls: 0, fours: 0, sixes: 0, status: 'non-striker', dismissal: 'not out', progression: [] },
        { name: 'Virat Kohli', runs: 0, balls: 0, fours: 0, sixes: 0, status: 'yet-to-bat', dismissal: 'not out', progression: [] },
        { name: 'Suryakumar Yadav', runs: 0, balls: 0, fours: 0, sixes: 0, status: 'yet-to-bat', dismissal: 'not out', progression: [] },
        { name: 'Rishabh Pant', runs: 0, balls: 0, fours: 0, sixes: 0, status: 'yet-to-bat', dismissal: 'not out', progression: [] },
        { name: 'Hardik Pandya', runs: 0, balls: 0, fours: 0, sixes: 0, status: 'yet-to-bat', dismissal: 'not out', progression: [] }
      ];
      match.striker = 'Rohit Sharma';
      match.nonStriker = 'Yashasvi Jaiswal';
    }

    if (match.bowlers.length === 0) {
      match.bowlers = [
        { name: 'Mitchell Starc', overs: 0, validBalls: 0, maidens: 0, runs: 0, wickets: 0, oversBreakdown: [] },
        { name: 'Pat Cummins', overs: 0, validBalls: 0, maidens: 0, runs: 0, wickets: 0, oversBreakdown: [] },
        { name: 'Josh Hazlewood', overs: 0, validBalls: 0, maidens: 0, runs: 0, wickets: 0, oversBreakdown: [] },
        { name: 'Adam Zampa', overs: 0, validBalls: 0, maidens: 0, runs: 0, wickets: 0, oversBreakdown: [] }
      ];
      match.currentBowler = 'Mitchell Starc';
    }

    if (!match.currentPartnership.player1) {
      match.currentPartnership.player1 = match.striker;
      match.currentPartnership.player2 = match.nonStriker;
    }
  }

  function bindEventListeners() {
    // Navigation Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const targetTabId = btn.getAttribute('data-tab');
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        
        btn.classList.add('active');
        document.getElementById(targetTabId).classList.add('active');

        // If Insights tab is opened, render charts
        if (targetTabId === 'tabInsights') {
          renderInsights();
        }
      });
    });

    // Run Scoring Buttons (0, 1, 2, 3, 4, 6)
    document.querySelectorAll('.btn-run').forEach(btn => {
      btn.addEventListener('click', () => {
        const runs = parseInt(btn.getAttribute('data-runs'), 10);
        recordBall({ runs: runs, extraType: null, isWicket: false });
      });
    });

    // Extras Buttons
    document.getElementById('btnWide').addEventListener('click', () => {
      recordBall({ runs: 1, extraType: 'wide', isWicket: false });
    });
    document.getElementById('btnNoBall').addEventListener('click', () => {
      recordBall({ runs: 1, extraType: 'noball', isWicket: false });
    });
    document.getElementById('btnBye').addEventListener('click', () => {
      recordBall({ runs: 1, extraType: 'bye', isWicket: false });
    });
    document.getElementById('btnLegBye').addEventListener('click', () => {
      recordBall({ runs: 1, extraType: 'legbye', isWicket: false });
    });

    // Undo Ball
    document.getElementById('btnUndoBall').addEventListener('click', undoLastBall);

    // Swap Strike
    document.getElementById('btnSwapStrike').addEventListener('click', swapStrike);

    // Finish Over
    document.getElementById('btnEndOver').addEventListener('click', () => {
      if (match.currentScore.ballsInOver > 0) {
        completeOver();
      } else {
        alert('No balls bowled in this over yet.');
      }
    });

    // Wicket Modal Triggers
    document.getElementById('btnWicketModal').addEventListener('click', openWicketModal);
    document.getElementById('btnCloseWicketModal').addEventListener('click', closeWicketModal);
    document.getElementById('btnCancelWicket').addEventListener('click', closeWicketModal);
    document.getElementById('btnConfirmWicket').addEventListener('click', handleConfirmWicket);

    // On-Field Players Modal Triggers
    document.getElementById('btnChangePlayers').addEventListener('click', openPlayersModal);
    document.getElementById('btnClosePlayersModal').addEventListener('click', closePlayersModal);
    document.getElementById('btnCancelPlayers').addEventListener('click', closePlayersModal);
    document.getElementById('btnSavePlayers').addEventListener('click', handleSavePlayers);

    // Setup Form
    document.getElementById('formMatchSetup').addEventListener('submit', (e) => {
      e.preventDefault();
      match.title = document.getElementById('inputMatchTitle').value.trim();
      match.team1 = document.getElementById('inputTeam1').value.trim();
      match.team2 = document.getElementById('inputTeam2').value.trim();
      match.battingTeam = match.team1;
      match.bowlingTeam = match.team2;
      match.totalOvers = parseInt(document.getElementById('inputTotalOvers').value, 10) || 20;
      
      const targetVal = document.getElementById('inputTarget').value.trim();
      match.target = targetVal ? parseInt(targetVal, 10) : null;

      saveToLocalStorage();
      renderUI();
      alert('Match setup saved successfully!');
    });

    // Add Custom Players
    document.getElementById('btnAddBatsman').addEventListener('click', () => {
      const name = document.getElementById('inputNewBatsman').value.trim();
      if (name) {
        match.batsmen.push({ name: name, runs: 0, balls: 0, fours: 0, sixes: 0, status: 'yet-to-bat', dismissal: 'not out', progression: [] });
        document.getElementById('inputNewBatsman').value = '';
        saveToLocalStorage();
        renderUI();
      }
    });

    document.getElementById('btnAddBowler').addEventListener('click', () => {
      const name = document.getElementById('inputNewBowler').value.trim();
      if (name) {
        match.bowlers.push({ name: name, overs: 0, validBalls: 0, maidens: 0, runs: 0, wickets: 0, oversBreakdown: [] });
        document.getElementById('inputNewBowler').value = '';
        saveToLocalStorage();
        renderUI();
      }
    });

    // Load Demo Match & Reset Match
    document.getElementById('btnLoadDemo').addEventListener('click', loadSampleMatch);
    document.getElementById('btnResetMatch').addEventListener('click', resetMatchData);
  }

  // ==========================================================================
  // BALL RECORDING & ENGINE
  // ==========================================================================

  function recordBall(event) {
    // event: { runs, extraType: 'wide'|'noball'|'bye'|'legbye'|null, isWicket, wicketInfo }
    
    // Save snapshot state for Undo
    match.ballLog.push(JSON.parse(JSON.stringify({
      currentScore: match.currentScore,
      striker: match.striker,
      nonStriker: match.nonStriker,
      currentBowler: match.currentBowler,
      batsmen: match.batsmen,
      bowlers: match.bowlers,
      oversData: match.oversData,
      fallOfWickets: match.fallOfWickets,
      currentPartnership: match.currentPartnership,
      currentOverBalls: match.currentOverBalls
    })));

    const isExtra = event.extraType !== null;
    const isValidBall = !(event.extraType === 'wide' || event.extraType === 'noball');

    let runsToScore = event.runs;
    let bowlerRunsConceded = event.runs;
    let batsmanRunsScored = 0;

    // Process Extras logic
    if (event.extraType === 'wide' || event.extraType === 'noball') {
      match.currentScore.extras.total += 1;
      if (event.extraType === 'wide') match.currentScore.extras.wides += 1;
      if (event.extraType === 'noball') match.currentScore.extras.noBalls += 1;
      // Runs added to total includes 1 extra penalty run
    } else if (event.extraType === 'bye' || event.extraType === 'legbye') {
      match.currentScore.extras.total += event.runs;
      if (event.extraType === 'bye') match.currentScore.extras.byes += event.runs;
      if (event.extraType === 'legbye') match.currentScore.extras.legByes += event.runs;
      bowlerRunsConceded = 0; // Byes & Leg Byes do not count against bowler
    } else {
      // Normal bat runs
      batsmanRunsScored = event.runs;
    }

    // Update Main Score
    match.currentScore.runs += runsToScore;

    // Update Striker Batsman Stats
    const strikerObj = getOrCreateBatsman(match.striker);
    if (strikerObj) {
      if (isValidBall) strikerObj.balls += 1;
      strikerObj.runs += batsmanRunsScored;
      if (batsmanRunsScored === 4) strikerObj.fours += 1;
      if (batsmanRunsScored === 6) strikerObj.sixes += 1;

      // Track progression over time (ball-by-ball cumulative runs)
      const currentBallIndex = strikerObj.progression.length + 1;
      strikerObj.progression.push({ ball: currentBallIndex, runs: strikerObj.runs });
    }

    // Update Bowler Stats
    const bowlerObj = getOrCreateBowler(match.currentBowler);
    if (bowlerObj) {
      bowlerObj.runs += bowlerRunsConceded;
      if (isValidBall) bowlerObj.validBalls += 1;
      bowlerObj.overs = formatOvers(bowlerObj.validBalls);
    }

    // Update Partnership
    match.currentPartnership.runs += runsToScore;
    if (isValidBall) match.currentPartnership.balls += 1;

    // Record Ball Pill display item
    let pillLabel = `${runsToScore}`;
    if (event.extraType === 'wide') pillLabel = `${runsToScore}WD`;
    else if (event.extraType === 'noball') pillLabel = `${runsToScore}NB`;
    else if (event.extraType === 'bye') pillLabel = `${runsToScore}B`;
    else if (event.extraType === 'legbye') pillLabel = `${runsToScore}LB`;
    if (event.isWicket) pillLabel = 'W';

    match.currentOverBalls.push({
      label: pillLabel,
      runs: runsToScore,
      isWicket: event.isWicket,
      isExtra: isExtra
    });

    // Process Wicket
    if (event.isWicket) {
      match.currentScore.wickets += 1;
      if (bowlerObj) bowlerObj.wickets += 1;

      const outBatsmanName = event.wicketInfo ? event.wicketInfo.outBatsman : match.striker;
      const outBatsmanObj = getOrCreateBatsman(outBatsmanName);
      if (outBatsmanObj) {
        outBatsmanObj.status = 'out';
        outBatsmanObj.dismissal = event.wicketInfo ? `${event.wicketInfo.type} ${event.wicketInfo.fielder ? 'c ' + event.wicketInfo.fielder : ''} b ${match.currentBowler}` : `b ${match.currentBowler}`;
      }

      // Record Fall of Wicket
      const currentOverFormatted = `${match.currentScore.overs}.${match.currentScore.ballsInOver + (isValidBall ? 1 : 0)}`;
      match.fallOfWickets.push({
        wicketNum: match.currentScore.wickets,
        runs: match.currentScore.runs,
        over: currentOverFormatted,
        batsman: outBatsmanName,
        partnershipRuns: match.currentPartnership.runs,
        partnershipBalls: match.currentPartnership.balls
      });

      // Reset Partnership for next pair
      const nextBatsmanName = event.wicketInfo && event.wicketInfo.nextBatsman ? event.wicketInfo.nextBatsman : 'New Batsman';
      if (outBatsmanName === match.striker) {
        match.striker = nextBatsmanName;
      } else {
        match.nonStriker = nextBatsmanName;
      }
      
      const newBatObj = getOrCreateBatsman(nextBatsmanName);
      if (newBatObj) newBatObj.status = (outBatsmanName === match.striker) ? 'striker' : 'non-striker';

      match.currentPartnership = {
        runs: 0,
        balls: 0,
        player1: match.striker,
        player2: match.nonStriker
      };
    } else {
      // Strike Rotation logic (Odd runs rotate strike)
      if (batsmanRunsScored % 2 !== 0 || (event.extraType === 'bye' || event.extraType === 'legbye') && runsToScore % 2 !== 0) {
        swapStrike();
      }
    }

    // Advance over counter if valid ball
    if (isValidBall) {
      match.currentScore.ballsInOver += 1;
      if (match.currentScore.ballsInOver === 6) {
        completeOver();
      }
    }

    saveToLocalStorage();
    renderUI();
  }

  function completeOver() {
    match.currentScore.overs += 1;
    match.currentScore.ballsInOver = 0;

    // Calculate runs & wickets in this over
    const overRuns = match.currentOverBalls.reduce((sum, b) => sum + b.runs, 0);
    const overWickets = match.currentOverBalls.filter(b => b.isWicket).length;

    // Record Requirement 1: Over-by-Over data
    match.oversData.push({
      over: match.currentScore.overs,
      runs: overRuns,
      wickets: overWickets,
      bowler: match.currentBowler,
      cumulativeRuns: match.currentScore.runs,
      cumulativeWickets: match.currentScore.wickets
    });

    // Bowler maiden check
    const bowlerObj = getOrCreateBowler(match.currentBowler);
    if (bowlerObj) {
      if (overRuns === 0) bowlerObj.maidens += 1;
      bowlerObj.oversBreakdown.push({
        over: match.currentScore.overs,
        runs: overRuns,
        wickets: overWickets
      });
    }

    // Reset current over pills & Swap Strike for new over
    match.currentOverBalls = [];
    swapStrike();

    // Check if match completed
    if (match.currentScore.overs >= match.totalOvers) {
      alert(`Innings Complete! Final Score: ${match.currentScore.runs}/${match.currentScore.wickets} in ${match.totalOvers} overs.`);
    }
  }

  function undoLastBall() {
    if (match.ballLog.length === 0) {
      alert('No recorded balls to undo.');
      return;
    }
    const previousState = match.ballLog.pop();
    match.currentScore = previousState.currentScore;
    match.striker = previousState.striker;
    match.nonStriker = previousState.nonStriker;
    match.currentBowler = previousState.currentBowler;
    match.batsmen = previousState.batsmen;
    match.bowlers = previousState.bowlers;
    match.oversData = previousState.oversData;
    match.fallOfWickets = previousState.fallOfWickets;
    match.currentPartnership = previousState.currentPartnership;
    match.currentOverBalls = previousState.currentOverBalls;

    saveToLocalStorage();
    renderUI();
  }

  function swapStrike() {
    const temp = match.striker;
    match.striker = match.nonStriker;
    match.nonStriker = temp;
    
    const bat1 = getOrCreateBatsman(match.striker);
    const bat2 = getOrCreateBatsman(match.nonStriker);
    if (bat1 && bat1.status !== 'out') bat1.status = 'striker';
    if (bat2 && bat2.status !== 'out') bat2.status = 'non-striker';
  }

  // ==========================================================================
  // MODALS & INPUT HANDLERS
  // ==========================================================================

  function openWicketModal() {
    const select = document.getElementById('selectOutBatsman');
    select.innerHTML = `
      <option value="${match.striker}">${match.striker} (Striker)</option>
      <option value="${match.nonStriker}">${match.nonStriker} (Non-Striker)</option>
    `;
    document.getElementById('inputFielder').value = '';
    document.getElementById('inputNextBatsman').value = '';
    document.getElementById('modalWicket').classList.add('active');
  }

  function closeWicketModal() {
    document.getElementById('modalWicket').classList.remove('active');
  }

  function handleConfirmWicket() {
    const outBatsman = document.getElementById('selectOutBatsman').value;
    const type = document.getElementById('selectDismissalType').value;
    const fielder = document.getElementById('inputFielder').value.trim();
    let nextBatsman = document.getElementById('inputNextBatsman').value.trim();

    if (!nextBatsman) {
      nextBatsman = `Batsman ${match.batsmen.length + 1}`;
    }

    closeWicketModal();

    recordBall({
      runs: 0,
      extraType: null,
      isWicket: true,
      wicketInfo: {
        outBatsman: outBatsman,
        type: type,
        fielder: fielder,
        nextBatsman: nextBatsman
      }
    });
  }

  function openPlayersModal() {
    document.getElementById('inputStrikerName').value = match.striker || '';
    document.getElementById('inputNonStrikerName').value = match.nonStriker || '';
    document.getElementById('inputBowlerName').value = match.currentBowler || '';
    document.getElementById('modalPlayers').classList.add('active');
  }

  function closePlayersModal() {
    document.getElementById('modalPlayers').classList.remove('active');
  }

  function handleSavePlayers() {
    const st = document.getElementById('inputStrikerName').value.trim();
    const nst = document.getElementById('inputNonStrikerName').value.trim();
    const bw = document.getElementById('inputBowlerName').value.trim();

    if (st) match.striker = st;
    if (nst) match.nonStriker = nst;
    if (bw) match.currentBowler = bw;

    getOrCreateBatsman(match.striker).status = 'striker';
    getOrCreateBatsman(match.nonStriker).status = 'non-striker';
    getOrCreateBowler(match.currentBowler);

    closePlayersModal();
    saveToLocalStorage();
    renderUI();
  }

  // ==========================================================================
  // UI RENDERING ENGINE
  // ==========================================================================

  function renderUI() {
    // Header & Meta
    document.getElementById('matchTitleText').textContent = match.title;
    document.getElementById('battingTeamName').textContent = match.battingTeam;
    
    // Main Score Banner
    document.getElementById('scoreRuns').textContent = match.currentScore.runs;
    document.getElementById('scoreWickets').textContent = match.currentScore.wickets;
    
    const formattedOvers = `${match.currentScore.overs}.${match.currentScore.ballsInOver}`;
    document.getElementById('scoreOvers').textContent = formattedOvers;
    document.getElementById('scoreTotalOvers').textContent = match.totalOvers;

    // Run Rates
    const totalBallsBowled = (match.currentScore.overs * 6) + match.currentScore.ballsInOver;
    const crr = totalBallsBowled > 0 ? (match.currentScore.runs / (totalBallsBowled / 6)).toFixed(2) : '0.00';
    document.getElementById('currentRunRate').textContent = crr;
    document.getElementById('scoreExtras').textContent = match.currentScore.extras.total;

    if (match.target) {
      document.getElementById('rrrBadge').style.display = 'flex';
      const runsNeeded = match.target - match.currentScore.runs;
      const ballsRemaining = (match.totalOvers * 6) - totalBallsBowled;
      const rrr = ballsRemaining > 0 ? ((runsNeeded / ballsRemaining) * 6).toFixed(2) : '0.00';
      document.getElementById('requiredRunRate').textContent = rrr;
    } else {
      document.getElementById('rrrBadge').style.display = 'none';
    }

    // On-Field Players Display
    const strikerObj = getOrCreateBatsman(match.striker);
    const nonStrikerObj = getOrCreateBatsman(match.nonStriker);
    const bowlerObj = getOrCreateBowler(match.currentBowler);

    document.getElementById('strikerName').textContent = match.striker || 'N/A';
    document.getElementById('strikerRuns').textContent = strikerObj ? strikerObj.runs : 0;
    document.getElementById('strikerBalls').textContent = strikerObj ? strikerObj.balls : 0;
    document.getElementById('strikerFours').textContent = strikerObj ? strikerObj.fours : 0;
    document.getElementById('strikerSixes').textContent = strikerObj ? strikerObj.sixes : 0;

    document.getElementById('nonStrikerName').textContent = match.nonStriker || 'N/A';
    document.getElementById('nonStrikerRuns').textContent = nonStrikerObj ? nonStrikerObj.runs : 0;
    document.getElementById('nonStrikerBalls').textContent = nonStrikerObj ? nonStrikerObj.balls : 0;
    document.getElementById('nonStrikerFours').textContent = nonStrikerObj ? nonStrikerObj.fours : 0;
    document.getElementById('nonStrikerSixes').textContent = nonStrikerObj ? nonStrikerObj.sixes : 0;

    document.getElementById('bowlerName').textContent = match.currentBowler || 'N/A';
    document.getElementById('bowlerWickets').textContent = bowlerObj ? bowlerObj.wickets : 0;
    document.getElementById('bowlerRuns').textContent = bowlerObj ? bowlerObj.runs : 0;
    document.getElementById('bowlerOvers').textContent = bowlerObj ? bowlerObj.overs : '0.0';
    
    const bowlerEcon = bowlerObj && bowlerObj.validBalls > 0 ? (bowlerObj.runs / (bowlerObj.validBalls / 6)).toFixed(2) : '0.00';
    document.getElementById('bowlerEcon').textContent = bowlerEcon;

    document.getElementById('currentPartnershipText').textContent = `${match.currentPartnership.runs} runs (${match.currentPartnership.balls} balls)`;
    document.getElementById('currentOverNumDisplay').textContent = match.currentScore.overs + 1;

    // Over timeline pills
    renderOverPills();

    // Tables
    renderScorecardTables();

    // Render Insights if active tab
    const activeTab = document.querySelector('.tab-content.active');
    if (activeTab && activeTab.id === 'tabInsights') {
      renderInsights();
    }
  }

  function renderOverPills() {
    const container = document.getElementById('currentOverPills');
    if (match.currentOverBalls.length === 0) {
      container.innerHTML = `<span class="empty-pill-msg">No balls bowled in this over yet</span>`;
      return;
    }

    container.innerHTML = match.currentOverBalls.map(b => {
      let className = 'ball-pill';
      if (b.runs === 4) className += ' run-4';
      if (b.runs === 6) className += ' run-6';
      if (b.isWicket) className += ' pill-wicket';
      if (b.isExtra) className += ' pill-extra';
      return `<div class="${className}">${b.label}</div>`;
    }).join('');
  }

  function renderScorecardTables() {
    // Batting Table
    document.getElementById('scBattingTeam').textContent = match.battingTeam;
    const tbodyBatting = document.querySelector('#tableBatting tbody');
    tbodyBatting.innerHTML = match.batsmen.map(b => {
      const sr = b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(1) : '0.0';
      const isCurrent = b.name === match.striker || b.name === match.nonStriker;
      return `
        <tr class="${isCurrent ? 'active-player-row' : ''}">
          <td><strong>${b.name}</strong> ${b.name === match.striker ? '<i class="fa-solid fa-star text-gold"></i>' : ''}</td>
          <td class="text-muted">${b.dismissal || 'not out'}</td>
          <td><strong>${b.runs}</strong></td>
          <td>${b.balls}</td>
          <td>${b.fours}</td>
          <td>${b.sixes}</td>
          <td>${sr}</td>
        </tr>
      `;
    }).join('');

    // Bowling Table
    const tbodyBowling = document.querySelector('#tableBowling tbody');
    tbodyBowling.innerHTML = match.bowlers.map(bw => {
      const econ = bw.validBalls > 0 ? (bw.runs / (bw.validBalls / 6)).toFixed(2) : '0.00';
      const isCurrent = bw.name === match.currentBowler;
      return `
        <tr class="${isCurrent ? 'active-player-row' : ''}">
          <td><strong>${bw.name}</strong></td>
          <td>${bw.overs}</td>
          <td>${bw.maidens}</td>
          <td>${bw.runs}</td>
          <td><strong>${bw.wickets}</strong></td>
          <td>${econ}</td>
        </tr>
      `;
    }).join('');

    // Fall of Wickets Table
    const tbodyFOW = document.querySelector('#tableFOW tbody');
    if (match.fallOfWickets.length === 0) {
      tbodyFOW.innerHTML = `<tr><td colspan="5" class="text-center text-muted">No wickets fallen yet</td></tr>`;
    } else {
      tbodyFOW.innerHTML = match.fallOfWickets.map(f => `
        <tr>
          <td>#${f.wicketNum}</td>
          <td><strong>${f.runs}</strong></td>
          <td>${f.over} ov</td>
          <td>${f.batsman}</td>
          <td>${f.partnershipRuns} runs (${f.partnershipBalls}b)</td>
        </tr>
      `).join('');
    }

    // Overs Breakdown List
    const oversList = document.getElementById('oversHistoryList');
    if (match.oversData.length === 0) {
      oversList.innerHTML = `<div class="empty-pill-msg text-center">No completed overs yet</div>`;
    } else {
      oversList.innerHTML = match.oversData.map(o => `
        <div class="over-row-item">
          <div class="over-row-info">
            <strong>Over ${o.over}</strong> (${o.bowler}) - ${o.wickets} wkt(s)
          </div>
          <div class="over-row-runs">+${o.runs} runs (${o.cumulativeRuns}/${o.cumulativeWickets})</div>
        </div>
      `).join('');
    }
  }

  // ==========================================================================
  // INSIGHTS & CHART.JS CONTROLLER MODULE
  // ==========================================================================

  function renderInsights() {
    calculatePOTM();
    renderChartRunRate();
    renderChartWicketTimeline();
    renderChartBatsmanSR();
    renderChartBowlerEcon();
    renderChartPartnerships();
    renderChartBatsmanProgression();
  }

  // Requirement 5: Bonus Auto Player of the Match Calculation
  function calculatePOTM() {
    const container = document.getElementById('potmCardBody');
    if (match.batsmen.length === 0 && match.bowlers.length === 0) {
      container.innerHTML = `
        <div class="potm-empty-state">
          <i class="fa-solid fa-chart-pie"></i>
          <p>Start recording balls or load sample data to unlock Player of the Match auto-calculation!</p>
        </div>`;
      return;
    }

    let topPlayer = null;
    let topScore = -1;
    let bestBatsman = null;
    let bestBatScore = -1;
    let bestBowler = null;
    let bestBowlScore = -1;

    // Evaluate Batsmen Scores
    match.batsmen.forEach(b => {
      const sr = b.balls > 0 ? (b.runs / b.balls) * 100 : 0;
      let score = (b.runs * 1) + (b.fours * 1) + (b.sixes * 2);
      if (b.runs >= 30) score += 10;
      if (b.runs >= 50) score += 20;
      if (sr >= 150 && b.balls >= 10) score += 15;
      else if (sr >= 120 && b.balls >= 10) score += 8;

      if (score > bestBatScore) {
        bestBatScore = score;
        bestBatsman = { ...b, score, sr: sr.toFixed(1) };
      }
      if (score > topScore) {
        topScore = score;
        topPlayer = { name: b.name, role: 'Batsman', detail: `${b.runs} runs off ${b.balls} balls (SR: ${sr.toFixed(1)})`, score };
      }
    });

    // Evaluate Bowlers Scores
    match.bowlers.forEach(bw => {
      const econ = bw.validBalls > 0 ? bw.runs / (bw.validBalls / 6) : 0;
      let score = (bw.wickets * 25) + (bw.maidens * 15);
      if (bw.wickets >= 3) score += 20;
      if (bw.validBalls >= 6) {
        if (econ <= 6.0) score += 15;
        else if (econ <= 7.5) score += 8;
      }

      if (score > bestBowlScore) {
        bestBowlScore = score;
        bestBowler = { ...bw, score, econ: econ.toFixed(2) };
      }
      if (score > topScore) {
        topScore = score;
        topPlayer = { name: bw.name, role: 'Bowler', detail: `${bw.wickets} wickets for ${bw.runs} runs (Econ: ${econ.toFixed(2)})`, score };
      }
    });

    if (!topPlayer) return;

    container.innerHTML = `
      <div class="potm-body-grid">
        <div class="potm-winner-box">
          <div class="potm-avatar"><i class="fa-solid fa-crown"></i></div>
          <div class="potm-info">
            <h2>${topPlayer.name}</h2>
            <span class="potm-team-tag">${topPlayer.role} • Rating Score: ${topPlayer.score} pts</span>
            <p class="potm-score-reason">${topPlayer.detail}</p>
          </div>
        </div>

        <div class="mini-performer-card">
          <div class="performer-badge"><i class="fa-solid fa-fire"></i> Best Batsman</div>
          <div class="performer-name">${bestBatsman ? bestBatsman.name : 'N/A'}</div>
          <div class="performer-stat">${bestBatsman ? `${bestBatsman.runs} runs (${bestBatsman.balls}b) • SR ${bestBatsman.sr}` : '-'}</div>
        </div>

        <div class="mini-performer-card">
          <div class="performer-badge"><i class="fa-solid fa-bullseye"></i> Best Bowler</div>
          <div class="performer-name">${bestBowler ? bestBowler.name : 'N/A'}</div>
          <div class="performer-stat">${bestBowler ? `${bestBowler.wickets}/${bestBowler.runs} (${bestBowler.overs} ov) • Econ ${bestBowler.econ}` : '-'}</div>
        </div>
      </div>
    `;
  }

  // Chart 1: Over-by-Over Runs & Cumulative Run Rate
  function renderChartRunRate() {
    const ctx = document.getElementById('chartRunRate');
    if (!ctx) return;

    const labels = match.oversData.map(o => `Ov ${o.over}`);
    const runsPerOver = match.oversData.map(o => o.runs);
    const cumulativeRunRate = match.oversData.map(o => (o.cumulativeRuns / o.over).toFixed(2));

    destroyChart('chartRunRate');

    chartInstances['chartRunRate'] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels.length > 0 ? labels : ['Ov 1'],
        datasets: [
          {
            label: 'Runs in Over',
            data: runsPerOver.length > 0 ? runsPerOver : [0],
            backgroundColor: 'rgba(6, 182, 212, 0.65)',
            borderColor: '#06b6d4',
            borderWidth: 1.5,
            borderRadius: 6,
            yAxisID: 'y'
          },
          {
            label: 'Cumulative Run Rate',
            data: cumulativeRunRate.length > 0 ? cumulativeRunRate : [0],
            type: 'line',
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            borderWidth: 3,
            tension: 0.35,
            pointRadius: 4,
            pointBackgroundColor: '#10b981',
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#f3f4f6', font: { family: 'Inter' } } }
        },
        scales: {
          x: { ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y: { type: 'linear', position: 'left', title: { display: true, text: 'Runs', color: '#06b6d4' }, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y1: { type: 'linear', position: 'right', title: { display: true, text: 'Run Rate', color: '#10b981' }, ticks: { color: '#9ca3af' }, grid: { drawOnChartArea: false } }
        }
      }
    });
  }

  // Chart 2: Wicket Timeline
  function renderChartWicketTimeline() {
    const ctx = document.getElementById('chartWicketTimeline');
    if (!ctx) return;

    const dataPoints = match.fallOfWickets.map(f => ({
      x: parseFloat(f.over),
      y: f.wicketNum,
      batsman: f.batsman,
      runs: f.runs
    }));

    destroyChart('chartWicketTimeline');

    chartInstances['chartWicketTimeline'] = new Chart(ctx, {
      type: 'line',
      data: {
        datasets: [{
          label: 'Wickets Fallen',
          data: dataPoints,
          borderColor: '#ef4444',
          backgroundColor: 'rgba(239, 68, 68, 0.2)',
          pointBackgroundColor: '#ef4444',
          pointBorderColor: '#ffffff',
          pointRadius: 7,
          pointHoverRadius: 9,
          borderWidth: 2,
          showLine: true
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#f3f4f6' } },
          tooltip: {
            callbacks: {
              label: (context) => {
                const raw = context.raw;
                return `Wkt #${raw.y}: ${raw.batsman} out at ${raw.runs} runs (${raw.x} ov)`;
              }
            }
          }
        },
        scales: {
          x: { type: 'linear', title: { display: true, text: 'Overs Bowled', color: '#9ca3af' }, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y: { title: { display: true, text: 'Wicket Number', color: '#ef4444' }, ticks: { precision: 0, color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } }
        }
      }
    });
  }

  // Chart 3: Batsman Strike Rate Comparison
  function renderChartBatsmanSR() {
    const ctx = document.getElementById('chartBatsmanSR');
    if (!ctx) return;

    const batted = match.batsmen.filter(b => b.balls > 0);
    const labels = batted.map(b => b.name);
    const srValues = batted.map(b => ((b.runs / b.balls) * 100).toFixed(1));

    destroyChart('chartBatsmanSR');

    chartInstances['chartBatsmanSR'] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels.length > 0 ? labels : ['No data'],
        datasets: [{
          label: 'Strike Rate',
          data: srValues.length > 0 ? srValues : [0],
          backgroundColor: 'rgba(245, 158, 11, 0.75)',
          borderColor: '#f59e0b',
          borderWidth: 1.5,
          borderRadius: 6
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { title: { display: true, text: 'Strike Rate (S/R)', color: '#9ca3af' }, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y: { ticks: { color: '#f3f4f6' }, grid: { display: false } }
        }
      }
    });
  }

  // Chart 4: Bowler Economy Rate Comparison
  function renderChartBowlerEcon() {
    const ctx = document.getElementById('chartBowlerEcon');
    if (!ctx) return;

    const activeBowlers = match.bowlers.filter(bw => bw.validBalls > 0);
    const labels = activeBowlers.map(bw => bw.name);
    const econValues = activeBowlers.map(bw => (bw.runs / (bw.validBalls / 6)).toFixed(2));

    destroyChart('chartBowlerEcon');

    chartInstances['chartBowlerEcon'] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels.length > 0 ? labels : ['No data'],
        datasets: [{
          label: 'Economy Rate',
          data: econValues.length > 0 ? econValues : [0],
          backgroundColor: 'rgba(139, 92, 246, 0.75)',
          borderColor: '#8b5cf6',
          borderWidth: 1.5,
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: '#f3f4f6' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y: { title: { display: true, text: 'Economy (Runs / Over)', color: '#9ca3af' }, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } }
        }
      }
    });
  }

  // Chart 5: Partnership Runs
  function renderChartPartnerships() {
    const ctx = document.getElementById('chartPartnerships');
    if (!ctx) return;

    const labels = match.fallOfWickets.map(f => `Wkt #${f.wicketNum}`);
    const dataRuns = match.fallOfWickets.map(f => f.partnershipRuns);

    // Include current ongoing partnership if active
    if (match.currentPartnership.runs > 0 || labels.length === 0) {
      labels.push(`Current (${match.striker} & ${match.nonStriker})`);
      dataRuns.push(match.currentPartnership.runs);
    }

    destroyChart('chartPartnerships');

    chartInstances['chartPartnerships'] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          label: 'Partnership Runs',
          data: dataRuns,
          backgroundColor: 'rgba(16, 185, 129, 0.75)',
          borderColor: '#10b981',
          borderWidth: 1.5,
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: '#f3f4f6' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y: { title: { display: true, text: 'Runs', color: '#9ca3af' }, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } }
        }
      }
    });
  }

  // Chart 6: Batsman Runs Progression over time
  function renderChartBatsmanProgression() {
    const ctx = document.getElementById('chartBatsmanProgression');
    if (!ctx) return;

    const colors = ['#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];
    const datasets = match.batsmen.filter(b => b.progression.length > 0).map((b, idx) => ({
      label: b.name,
      data: b.progression.map(p => ({ x: p.ball, y: p.runs })),
      borderColor: colors[idx % colors.length],
      backgroundColor: colors[idx % colors.length],
      borderWidth: 2.5,
      tension: 0.2,
      pointRadius: 3
    }));

    destroyChart('chartBatsmanProgression');

    chartInstances['chartBatsmanProgression'] = new Chart(ctx, {
      type: 'line',
      data: { datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#f3f4f6' } } },
        scales: {
          x: { type: 'linear', title: { display: true, text: 'Balls Faced', color: '#9ca3af' }, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y: { title: { display: true, text: 'Cumulative Runs', color: '#9ca3af' }, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } }
        }
      }
    });
  }

  function destroyChart(chartKey) {
    if (chartInstances[chartKey]) {
      chartInstances[chartKey].destroy();
      delete chartInstances[chartKey];
    }
  }

  // ==========================================================================
  // DATA HELPERS & LOCAL STORAGE
  // ==========================================================================

  function getOrCreateBatsman(name) {
    if (!name) return null;
    let b = match.batsmen.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!b) {
      b = { name: name, runs: 0, balls: 0, fours: 0, sixes: 0, status: 'yet-to-bat', dismissal: 'not out', progression: [] };
      match.batsmen.push(b);
    }
    return b;
  }

  function getOrCreateBowler(name) {
    if (!name) return null;
    let bw = match.bowlers.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!bw) {
      bw = { name: name, overs: 0, validBalls: 0, maidens: 0, runs: 0, wickets: 0, oversBreakdown: [] };
      match.bowlers.push(bw);
    }
    return bw;
  }

  function formatOvers(validBalls) {
    const ov = Math.floor(validBalls / 6);
    const rem = validBalls % 6;
    return rem === 0 ? ov : `${ov}.${rem}`;
  }

  function saveToLocalStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(match));
    } catch (e) {
      console.warn('LocalStorage error', e);
    }
  }

  function loadFromLocalStorage() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        match = JSON.parse(saved);
      }
    } catch (e) {
      console.warn('Could not parse stored match data', e);
    }
  }

  function resetMatchData() {
    if (confirm('Are you sure you want to reset all current match data?')) {
      localStorage.removeItem(STORAGE_KEY);
      match = {
        id: 'match_' + Date.now(),
        title: 'India vs Australia - T20 Final',
        team1: 'India',
        team2: 'Australia',
        battingTeam: 'India',
        bowlingTeam: 'Australia',
        totalOvers: 20,
        target: null,
        currentScore: { runs: 0, wickets: 0, overs: 0, ballsInOver: 0, extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 } },
        striker: null,
        nonStriker: null,
        currentBowler: null,
        oversData: [],
        batsmen: [],
        bowlers: [],
        fallOfWickets: [],
        currentPartnership: { runs: 0, balls: 0, player1: null, player2: null },
        currentOverBalls: [],
        ballLog: []
      };
      setupDefaultSquadIfEmpty();
      saveToLocalStorage();
      renderUI();
      alert('Match state reset successfully.');
    }
  }

  // Pre-Loaded Sample Match Loader (1-Click feature for testing visual insights)
  function loadSampleMatch() {
    match = {
      id: 'match_sample_101',
      title: 'India vs Australia - T20 Championship Final',
      team1: 'India',
      team2: 'Australia',
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      totalOvers: 20,
      target: 185,
      currentScore: {
        runs: 142,
        wickets: 4,
        overs: 15,
        ballsInOver: 0,
        extras: { wides: 4, noBalls: 1, byes: 2, legByes: 1, total: 8 }
      },
      striker: 'Hardik Pandya',
      nonStriker: 'Suryakumar Yadav',
      currentBowler: 'Mitchell Starc',
      
      oversData: [
        { over: 1, runs: 8, wickets: 0, bowler: 'Mitchell Starc', cumulativeRuns: 8, cumulativeWickets: 0 },
        { over: 2, runs: 12, wickets: 0, bowler: 'Pat Cummins', cumulativeRuns: 20, cumulativeWickets: 0 },
        { over: 3, runs: 14, wickets: 1, bowler: 'Mitchell Starc', cumulativeRuns: 34, cumulativeWickets: 1 },
        { over: 4, runs: 6, wickets: 0, bowler: 'Josh Hazlewood', cumulativeRuns: 40, cumulativeWickets: 1 },
        { over: 5, runs: 9, wickets: 0, bowler: 'Pat Cummins', cumulativeRuns: 49, cumulativeWickets: 1 },
        { over: 6, runs: 16, wickets: 0, bowler: 'Adam Zampa', cumulativeRuns: 65, cumulativeWickets: 1 },
        { over: 7, runs: 5, wickets: 1, bowler: 'Josh Hazlewood', cumulativeRuns: 70, cumulativeWickets: 2 },
        { over: 8, runs: 11, wickets: 0, bowler: 'Adam Zampa', cumulativeRuns: 81, cumulativeWickets: 2 },
        { over: 9, runs: 7, wickets: 0, bowler: 'Pat Cummins', cumulativeRuns: 88, cumulativeWickets: 2 },
        { over: 10, runs: 15, wickets: 0, bowler: 'Mitchell Starc', cumulativeRuns: 103, cumulativeWickets: 2 },
        { over: 11, runs: 4, wickets: 1, bowler: 'Adam Zampa', cumulativeRuns: 107, cumulativeWickets: 3 },
        { over: 12, runs: 10, wickets: 0, bowler: 'Josh Hazlewood', cumulativeRuns: 117, cumulativeWickets: 3 },
        { over: 13, runs: 18, wickets: 0, bowler: 'Mitchell Starc', cumulativeRuns: 135, cumulativeWickets: 3 },
        { over: 14, runs: 3, wickets: 1, bowler: 'Pat Cummins', cumulativeRuns: 138, cumulativeWickets: 4 },
        { over: 15, runs: 4, wickets: 0, bowler: 'Adam Zampa', cumulativeRuns: 142, cumulativeWickets: 4 }
      ],

      batsmen: [
        {
          name: 'Rohit Sharma',
          runs: 48,
          balls: 26,
          fours: 5,
          sixes: 3,
          status: 'out',
          dismissal: 'c Smith b Starc',
          progression: [{ball:1,runs:0},{ball:2,runs:4},{ball:3,runs:8},{ball:4,runs:10},{ball:5,runs:16},{ball:6,runs:22},{ball:7,runs:28},{ball:8,runs:34},{ball:9,runs:40},{ball:10,runs:48}]
        },
        {
          name: 'Yashasvi Jaiswal',
          runs: 18,
          balls: 14,
          fours: 2,
          sixes: 1,
          status: 'out',
          dismissal: 'c Cummins b Hazlewood',
          progression: [{ball:1,runs:1},{ball:2,runs:5},{ball:3,runs:9},{ball:4,runs:13},{ball:5,runs:18}]
        },
        {
          name: 'Virat Kohli',
          runs: 42,
          balls: 30,
          fours: 4,
          sixes: 1,
          status: 'out',
          dismissal: 'b Zampa',
          progression: [{ball:1,runs:2},{ball:2,runs:6},{ball:3,runs:12},{ball:4,runs:18},{ball:5,runs:25},{ball:6,runs:32},{ball:7,runs:42}]
        },
        {
          name: 'Rishabh Pant',
          runs: 14,
          balls: 9,
          fours: 2,
          sixes: 0,
          status: 'out',
          dismissal: 'lbw b Cummins',
          progression: [{ball:1,runs:4},{ball:2,runs:8},{ball:3,runs:14}]
        },
        {
          name: 'Suryakumar Yadav',
          runs: 12,
          balls: 8,
          fours: 1,
          sixes: 1,
          status: 'non-striker',
          dismissal: 'not out',
          progression: [{ball:1,runs:6},{ball:2,runs:12}]
        },
        {
          name: 'Hardik Pandya',
          runs: 0,
          balls: 3,
          fours: 0,
          sixes: 0,
          status: 'striker',
          dismissal: 'not out',
          progression: [{ball:1,runs:0}]
        }
      ],

      bowlers: [
        {
          name: 'Mitchell Starc',
          overs: '4.0',
          validBalls: 24,
          maidens: 0,
          runs: 55,
          wickets: 1,
          oversBreakdown: [{over:1,runs:8,wickets:0},{over:3,runs:14,wickets:1},{over:10,runs:15,wickets:0},{over:13,runs:18,wickets:0}]
        },
        {
          name: 'Pat Cummins',
          overs: '4.0',
          validBalls: 24,
          maidens: 0,
          runs: 31,
          wickets: 1,
          oversBreakdown: [{over:2,runs:12,wickets:0},{over:5,runs:9,wickets:0},{over:9,runs:7,wickets:0},{over:14,runs:3,wickets:1}]
        },
        {
          name: 'Josh Hazlewood',
          overs: '3.0',
          validBalls: 18,
          maidens: 0,
          runs: 21,
          wickets: 1,
          oversBreakdown: [{over:4,runs:6,wickets:0},{over:7,runs:5,wickets:1},{over:12,runs:10,wickets:0}]
        },
        {
          name: 'Adam Zampa',
          overs: '4.0',
          validBalls: 24,
          maidens: 0,
          runs: 35,
          wickets: 1,
          oversBreakdown: [{over:6,runs:16,wickets:0},{over:8,runs:11,wickets:0},{over:11,runs:4,wickets:1},{over:15,runs:4,wickets:0}]
        }
      ],

      fallOfWickets: [
        { wicketNum: 1, runs: 34, over: '3.0', batsman: 'Rohit Sharma', partnershipRuns: 34, partnershipBalls: 18 },
        { wicketNum: 2, runs: 70, over: '7.0', batsman: 'Yashasvi Jaiswal', partnershipRuns: 36, partnershipBalls: 24 },
        { wicketNum: 3, runs: 107, over: '11.0', batsman: 'Virat Kohli', partnershipRuns: 37, partnershipBalls: 24 },
        { wicketNum: 4, runs: 138, over: '14.0', batsman: 'Rishabh Pant', partnershipRuns: 31, partnershipBalls: 18 }
      ],

      currentPartnership: {
        runs: 4,
        balls: 6,
        player1: 'Suryakumar Yadav',
        player2: 'Hardik Pandya'
      },

      currentOverBalls: [
        { label: '1', runs: 1, isWicket: false, isExtra: false },
        { label: '0', runs: 0, isWicket: false, isExtra: false },
        { label: '2', runs: 2, isWicket: false, isExtra: false },
        { label: '1WD', runs: 1, isWicket: false, isExtra: true }
      ],

      ballLog: []
    };

    saveToLocalStorage();
    renderUI();
    
    // Switch to Insights tab automatically
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    
    const insightsTabBtn = document.querySelector('[data-tab="tabInsights"]');
    if (insightsTabBtn) insightsTabBtn.classList.add('active');
    
    const insightsTabContent = document.getElementById('tabInsights');
    if (insightsTabContent) insightsTabContent.classList.add('active');
    
    renderInsights();
    alert('Sample match data loaded! Navigated to Insights & Analytics dashboard.');
  }

})();
