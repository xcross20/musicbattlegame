/** Shared broadcast-stage scenery: restrained color and lighting behind each game phase. */
export default function SceneBackground() {
  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none arena-scene" aria-hidden="true">
      <div className="arena-spotlight arena-spotlight-blue" />
      <div className="arena-spotlight arena-spotlight-pink" />
      <div className="arena-stage-lines" />
      <div className="arena-floor" />
      <div className="arena-vignette" />
    </div>
  )
}
