import type { Instance } from './types'

export type LaidOut = {
  instance: Instance
  /** Column index within the cluster. */
  lane: number
  /** Total columns in this instance's cluster — the divisor for width. */
  lanes: number
}

/**
 * Assign side-by-side lanes to overlapping instances.
 * Instances that transitively overlap form a cluster and share a lane count,
 * so a cluster renders as an even split rather than ragged widths.
 *
 * Grouping by weekday is done here rather than trusted to the caller: an
 * instance never spans two days, so two instances on different weekdays can
 * never share a lane, and a caller that forgot to filter would otherwise get
 * half-width blocks in separate columns.
 */
export function assignLanes(instances: Instance[]): LaidOut[] {
  const live = instances
    .filter((i) => i.deletedAt === null)
    .sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin || a.id.localeCompare(b.id))

  let currentWeekday: number | null = null

  const placed: { instance: Instance; lane: number; cluster: number }[] = []
  let clusterId = 0
  let clusterEnd = -1
  let laneEnds: number[] = []

  for (const instance of live) {
    // A new weekday always starts a new cluster, as does a start at or after
    // every open lane's end.
    if (instance.weekday !== currentWeekday) {
      currentWeekday = instance.weekday
      clusterEnd = -1
    }
    if (instance.startMin >= clusterEnd) {
      clusterId += 1
      laneEnds = []
      clusterEnd = -1
    }

    let lane = laneEnds.findIndex((end) => end <= instance.startMin)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = instance.startMin + instance.durationMin

    clusterEnd = Math.max(clusterEnd, instance.startMin + instance.durationMin)
    placed.push({ instance, lane, cluster: clusterId })
  }

  const widths = new Map<number, number>()
  for (const p of placed) {
    widths.set(p.cluster, Math.max(widths.get(p.cluster) ?? 1, p.lane + 1))
  }

  return placed.map((p) => ({
    instance: p.instance,
    lane: p.lane,
    lanes: widths.get(p.cluster) ?? 1,
  }))
}
