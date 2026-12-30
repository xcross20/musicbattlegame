import { useCallback, useState, useEffect, useLayoutEffect, useRef } from 'react'
import LobbyScreen from './components/LobbyScreen'
import SetupScreen from './components/SetupScreen'
import PromptScreen from './components/PromptScreen'
import PickScreen from './components/PickScreen'
import RevealScreen from './components/RevealScreen'
import WinnerScreen from './components/WinnerScreen'
import { usePlaybackPreparation, shouldRefreshPreparation } from './components/SmartPlaybackEngine'
import { storePlaybackSources } from './gameState'
import type { SongPick } from './types'
import type { SongResult } from './lib/api'
import { judgeWithAi, pickLabel } from './lib/api'
import { playEffect, unlockEffects } from './lib/sound'
import { activePlayer, canVisit, choosePrompt, closeDefense, freshGame, furthest, lockCategory, lockPick, makeGame, navigate, nextRound, recordAward, restoreGame, roundToken, vetoCategory, STORAGE_KEY } from './gameState'
import type { GameState, GameConfig } from './gameState'
import type { Phase, Prompt, RoundWinner, PlayerKey } from './types'
export type { GameState } from './gameState'

const phaseHash = (phase: Phase) => '#/' + phase
function readStored() {
  try {
    const saved = restoreGame(sessionStorage.getItem(STORAGE_KEY))
    const requested = location.hash ? location.hash.slice(2) : 'home'
    return canVisit(saved, requested) ? navigate(saved, requested) : saved
  } catch { return freshGame() }
}

export default function App() {
  const [state, renderState] = useState<GameState>(readStored)
  const live = useRef(state)
  const [storageFailed, setStorageFailed] = useState(false)
  const requested = useRef<string | null>(null)
  const [effects, setEffects] = useState(() => { try { return sessionStorage.getItem('song-battle-effects') === 'on' } catch { return false } })
  const previousPhase = useRef(state.phase)
  useEffect(() => {
    if (effects && previousPhase.current !== state.phase) playEffect(state.phase === 'winner' ? 'victory' : state.phase === 'reveal' ? 'reveal' : 'click')
    previousPhase.current = state.phase
  }, [state.phase, effects])
  useEffect(() => {
    if (!effects) return
    const unlock = () => unlockEffects()
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [effects])
  const toggleEffects = () => {
    if (!effects) unlockEffects()
    setEffects(!effects)
    try { sessionStorage.setItem('song-battle-effects', !effects ? 'on' : 'off') } catch { /* unavailable */ }
  }

  // One synchronous transaction per state change: save the complete session before
  // navigation, and prevent delayed/repeated callbacks from overwriting it.
  const commit = useCallback((action: React.SetStateAction<GameState>, historyMode: 'push' | 'replace' | 'none' = 'push') => {
    const previous = live.current
    const next = typeof action === 'function' ? action(previous) : action
    live.current = next
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { setStorageFailed(true) }
    if (next !== previous) renderState(next)
    if (historyMode !== 'none') {
      const hash = phaseHash(next.phase)
      if (location.hash !== hash || roundToken(previous) !== roundToken(next)) {
        const mode = historyMode === 'replace' ? 'replaceState' : 'pushState'
        history[mode]({ songBattle: roundToken(next), phase: next.phase }, '', hash)
      }
    }
  }, [])

  useLayoutEffect(() => {
    // On reload the saved round is authoritative. Back/forward changes only the
    // view of the current round, never the game or its awarded points.
    const requested = location.hash ? location.hash.slice(2) : 'home'
    if (canVisit(live.current, requested)) commit(s => navigate(s, requested), 'replace')
    history.replaceState({ songBattle: roundToken(live.current), phase: live.current.phase }, '', phaseHash(live.current.phase))
    const pop = () => {
      const target = location.hash ? location.hash.slice(2) : 'home'
      const current = live.current
      const phase = canVisit(current, target) ? target : furthest(current)
      commit(s => navigate(s, phase), 'replace')
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [commit])

  // Absolute pick/defend deadlines are not reset by a view change or refresh.
  useEffect(() => {
    const deadline = state.pickDeadline
    if (deadline === null) return
    const token = roundToken(state)
    const key = activePlayer(state)
    const expire = () => commit(s => roundToken(s) === token && s.pickDeadline === deadline && Date.now() >= deadline ? lockPick(s, key) : s)
    const timer = window.setTimeout(expire, Math.max(0, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [state.gameId, state.round, state.pickDeadline, commit])
  useEffect(() => {
    if (state.reveal.stage !== 'defend' || state.reveal.defendDeadline === null) return
    const token = roundToken(state)
    const deadline = state.reveal.defendDeadline
    const defender = state.reveal.defender
    const timer = window.setTimeout(() => commit(s => roundToken(s) === token ? closeDefense(s, defender, deadline) : s), Math.max(0, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [state.gameId, state.round, state.reveal.stage, state.reveal.defender, state.reveal.defendDeadline, commit])

  const preparationRound=roundToken(state)
  const prepareP1=useCallback((pick:SongPick,sources:SongResult[],retry:boolean)=>commit(s=>roundToken(s)===preparationRound?storePlaybackSources(s,'p1',pick,sources,retry):s,'none'),[preparationRound,commit])
  const prepareP2=useCallback((pick:SongPick,sources:SongResult[],retry:boolean)=>commit(s=>roundToken(s)===preparationRound?storePlaybackSources(s,'p2',pick,sources,retry):s,'none'),[preparationRound,commit])
  usePlaybackPreparation(state.picks.p1,state.locked.p1&&state.roundWinner===null,state.reveal.playback.p1.preparedAt,preparationRound,shouldRefreshPreparation(state,'p1'),prepareP1)
  usePlaybackPreparation(state.picks.p2,state.locked.p2&&state.roundWinner===null,state.reveal.playback.p2.preparedAt,preparationRound,shouldRefreshPreparation(state,'p2'),prepareP2)
  // AI prefetch is owned by the round, not a mounted reveal screen.
  useEffect(() => {
    const token = roundToken(state)
    if (state.judgeMode !== 'ai' || !state.revealStarted || !state.locked.p1 || !state.locked.p2 ||
        state.roundWinner !== null || state.reveal.verdict || state.reveal.judgeError || requested.current === token) return
    requested.current = token
    const p = state.prompt
    judgeWithAi({ promptText: p.text, promptKind: p.kind, yearFrom: p.yearFrom, yearTo: p.yearTo, hint: p.hint,
      song1: pickLabel(state.picks.p1), song2: pickLabel(state.picks.p2),
      song1Year: state.picks.p1?.year, song2Year: state.picks.p2?.year,
      player1Name: state.player1.name, player2Name: state.player2.name })
      .then(verdict => commit(s => roundToken(s) === token ? { ...s, reveal: { ...s.reveal, verdict } } : s))
      .catch(() => commit(s => roundToken(s) === token ? { ...s, reveal: { ...s.reveal, judgeError: 'AI judge unavailable. You can award this round manually.' } } : s))
  }, [state.gameId, state.round, state.locked.p1, state.locked.p2, state.revealStarted, state.judgeMode, state.reveal.verdict, state.reveal.judgeError, state.roundWinner, commit])

  const token = roundToken(state)
  const onJump = (phase: Phase) => commit(s => navigate(s, phase))
  const startGame = (config: GameConfig) => {
    if (live.current.gameId && !window.confirm('Start a new match? This discards your current match.')) return
    commit(makeGame(config))
  }

  return (
    <div className="min-h-screen bg-[#0d0f19] text-white">
      <div className="relative z-30 flex items-center justify-between px-4 py-2 bg-[#0b101c] border-b border-white/10 text-[10px] tracking-widest uppercase">
        <button className="brand-wordmark" type="button" aria-label="Song Battle home" onClick={() => onJump('home')}><span aria-hidden="true">♫</span> SONG BATTLE <small>V2.7</small></button>
        <button type="button" aria-pressed={effects} onClick={toggleEffects} className="text-lime-200 px-2 py-1 rounded border border-white/20">Effects {effects ? 'on' : 'off'}</button>
      </div>
      {storageFailed && <div role="alert" className="text-center text-xs bg-amber-900 text-white p-2">Session storage is unavailable. Keep this tab open to retain your match.</div>}
      {state.phase === 'home' && <LobbyScreen state={state} onStart={() => onJump('setup')} onResume={() => onJump(furthest(live.current))} />}
      {state.phase === 'setup' && <SetupScreen onStart={startGame} onHome={() => onJump('home')} hasMatch={!!state.gameId}
        initial={{ player1Name: state.player1.name === 'Player 1' ? '' : state.player1.name,
          player2Name: state.player2.name === 'Player 2' ? '' : state.player2.name, judgeMode: state.judgeMode,
          targetPoints: state.targetPoints, categoryMode: state.categoryMode, defenseEnabled: state.defenseEnabled }} />}
      {state.phase === 'prompt' && <PromptScreen state={state} onSelect={(p: Prompt) => commit(s => roundToken(s) === token ? choosePrompt(s, p) : s)}
        onStartPicking={() => commit(s => roundToken(s) === token ? lockCategory(s) : s)} onVeto={(key: PlayerKey) => commit(s => roundToken(s) === token ? vetoCategory(s,key) : s)} onJump={onJump} />}
      {state.phase === 'pick' && <PickScreen key={token} state={state}
        setState={action => commit(s => roundToken(s) === token ? (typeof action === 'function' ? action(s) : action) : s)} onJump={onJump} />}
      {state.phase === 'reveal' && <RevealScreen key={token} state={state}
        setState={action => commit(s => roundToken(s) === token ? (typeof action === 'function' ? action(s) : action) : s)}
        onAward={(winner: RoundWinner) => commit(s => recordAward(s, winner, token))} onJump={onJump} />}
      {state.phase === 'winner' && <WinnerScreen state={state} onNextRound={() => commit(s => nextRound(s, token))}
        onPlayAgain={() => commit(s => roundToken(s) === token && s.champion !== null ? freshGame() : s)} onJump={onJump} />}
    </div>
  )
}
