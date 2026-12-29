export const doorLocks = ['lowerRod', 'topKnob', 'topRod'] as const
const accessories = {
  lowerRod: 0,
  topKnob: 0,
  topRod: 0,
  rack: 0,
  screw: 0,
  legs: 0,
  boltL: 0,
  boltR: 0,
  earthBolt: 0,
  strap: 0,
  plugA: 0,
  plugB: 0,
  cables: 0,
  outside: 0,
  groundTool: 0,
  breakerTool: 0,
}
export type Accessory = keyof typeof accessories
export type Axis =
  | Accessory
  | 'door'
  | 'latchLeft'
  | 'latchRight'
  | 'ground'
  | 'core'
  | 'interlock'
  | 'breaker'
  | 'trip'
export type Command = readonly [Axis, 0 | 1] | readonly ['core', 0.5]
const fasteners: Accessory[] = ['boltL', 'boltR', 'earthBolt', 'plugA', 'plugB']
const leads: Accessory[] = ['strap', 'cables']
const connections = [...fasteners, ...leads]
const automaticReconnect = [leads, fasteners.filter((key) => key !== 'boltL' && key !== 'boltR')]
const keys = Object.keys(accessories) as Accessory[]

export type ButtonId = 'upper' | 'middle' | 'lower'

export interface PoseState {
  secondaryPowered?: boolean
  service?: typeof accessories
  door: number
  press: number
  pressMiddle: number
  pressLower: number
  crank: number
  latchLeft: number
  latchRight: number
  interlock: number
  closeStroke: number
  breaker: number
  trip: number
  ground: number
  core: number
  drive?: number
}

export class Motion {
  service = { ...accessories }
  private goals = { ...accessories }
  private freeReturn = false
  private freeReturned = false
  get secondaryPower() {
    const position = this.service.topKnob
    if (position !== this.goals.topKnob) return '转动中'
    if (this.core !== 1 || this.coreTarget !== 1) return '未上电'
    // Open-door power is a simulated indication, never a release of the closing interlock.
    if (this.openDrive) return '已上电'
    return position === 0 && !this.door && !this.target && !this.latchLeft && !this.latchLeftTarget
      ? '已上电'
      : '未上电'
  }
  get stable() {
    return !this.anyMoving && !this.heldButton
  }

  value(axis: Axis) {
    return Object.hasOwn(accessories, axis)
      ? this.service[axis as Accessory]
      : this[axis as Exclude<Axis, Accessory>]
  }

  command([axis, to]: Command) {
    switch (axis) {
      case 'door':
        return this.target === to || this.toggle()
      case 'ground':
        return this.setGround(to)
      case 'interlock':
        return this.setInterlock(to)
      case 'breaker':
        return to && this.service.breakerTool ? this.manualClose() : this.setBreaker(to)
      case 'core':
        return this.setCore(to)
      case 'trip':
        this.setTrip(!!to)
        return true
      case 'latchLeft':
        return this.setLatch('left', to)
      case 'latchRight':
        return this.setLatch('right', to)
    }
    return this.setAccessoryTarget(axis, to)
  }

  // Evaluate a panel action without changing targets or clearing the live warning.
  previewBlock(action: (model: Motion) => boolean) {
    const copy = Object.assign(new Motion(), this)
    copy.service = { ...this.service }
    copy.goals = { ...this.goals }
    copy.pressing = new Set(this.pressing)
    copy.blockedReason = ''
    return action(copy) ? '' : copy.blockedReason || '请等待机构停稳'
  }

  get cartReleased() {
    return connections.every((k) => this.service[k] === 1)
  }

  get cartPreparation() {
    if (!this.goals.outside || this.cartReleased) return ''
    return fasteners.some((k) => this.service[k] < 1) ? '正在拆下螺栓与插头' : '正在移开铜带与线束'
  }

  get cartReconnecting() {
    return this.freeReturn && !this.service.outside
  }

  get cartNeedsRefit() {
    return this.freeReturned && !this.service.outside && !this.goals.outside &&
      !!(this.service.boltL || this.service.boltR)
  }

  moveFreeCart(position?: number) {
    if (position === 0 && this.cartReconnecting) return true
    const to = position ?? (this.service.outside ? 0 : 1)
    if (to > 0 && Number.isFinite(to) && !this.service.outside && !this.cartReleased) {
      // Validate the entire sequence before changing any target, including partially dismantled states.
      const released = { ...this.service }
      for (const key of connections) {
        if (released[key] === 1) continue
        if (!this.allowsAccessory(key, 1, released)) return false
        released[key] = 1
      }
      if (!this.allowsAccessory('outside', to, released)) return false
      for (const key of connections) {
        this.goals[key] = 1
        if (position !== undefined) this.service[key] = 1
      }
      this.freeReturned = false
      this.goals.outside = Math.min(1, to)
      this.crank = this.emptyTravel
      if (position !== undefined) this.service.outside = this.goals.outside
      return this.clearBlock()
    }
    const returning = this.service.outside > 0 && to === 0
    const accepted = position === undefined
      ? this.command(['outside', to === 0 ? 0 : 1])
      : this.setOutside(position)
    if (accepted && returning) this.freeReturned = this.freeReturn = true
    return accepted
  }

  setOutside(value: number) {
    if (!Number.isFinite(value)) return this.block('小车外抽位置无效')
    if (!this.setAccessoryTarget('outside', Math.min(1, Math.max(0, value)))) return false
    this.service.outside = this.goals.outside
    return true
  }

  toolIdle(tool: 'groundTool' | 'breakerTool') {
    if (this.service[tool] !== this.goals[tool]) return false
    if (tool === 'groundTool') return this.ground === this.groundTarget
    return (
      this.breaker === this.breakerTarget &&
      !this.closing &&
      !this.closeStroke &&
      !this.stopping &&
      !this.tripHeld &&
      !this.trip
    )
  }

  private allowsAccessory(axis: Accessory, to: number, a = this.service) {
    if (axis === 'lowerRod' || axis === 'topKnob' || axis === 'topRod') {
      // Free observation exposes each lock independently. Mechanical engagement is
      // resolved during the stroke, so a misaligned notch leaves a reversible
      // partial position instead of rejecting the input up front.
      const mechanicalStop = (axis === 'topRod' && (a.topKnob < 1 || this.goals.topKnob < 1)) ||
        (axis === 'lowerRod' && (this.interlock > 0 || this.interlockTarget > 0))
      if (a[axis] !== this.goals[axis] && to === this.goals[axis] && axis === 'topKnob')
        return this.block('请等待当前锁件到位')
      if (axis === 'topRod' && (a.topKnob !== 1 || this.goals.topKnob !== 1))
        this.blockedReason = '顶部旋钮缺口未对准，闭锁杆只能转到受阻位置'
      if (axis === 'lowerRod' && (this.interlock || this.interlockTarget))
        this.blockedReason = '右侧下盘缺口未对准，下部闭锁杆只能转到受阻位置'
    } else if (axis === 'groundTool' || axis === 'breakerTool') {
      if (!this.toolIdle(axis)) return this.block('请等待手柄和操作轴停稳')
    } else {
      if (!this.stable) return this.block('请等待机构停稳')
      if (this.door !== 1 || this.core || this.breaker || this.interlock)
        return this.block('需开门、隔离、解锁并分闸')
      if (a.outside && axis !== 'outside') return this.block('请先将小车推回隔离端')
      if (axis === 'rack' && (a.legs || a.screw)) return this.block('请先折叠并固定支腿')
      if (axis === 'screw' && (!a.rack || a.legs)) return this.block('外轨需放平且支腿折叠')
      if (axis === 'legs' && !to && (a.boltL || a.boltR))
        return this.block('请先装回左右固定螺栓')
      if (axis === 'legs' && !to && connections.some((k) => a[k]))
        return this.block('请先复装其余连接件')
      if (axis === 'legs' && (!a.rack || !a.screw)) return this.block('请先放平外轨并解除支腿固定')
      if (
        (connections.includes(axis) || axis === 'outside') &&
        !(a.rack === 1 && a.legs === 1 && a.screw === 1)
      )
        return this.block('检修外轨尚未支稳')
      if (axis === 'outside' && connections.some((k) => a[k] !== 1))
        return this.block('固定、铜带、插接或线束尚未解除')
      if ((axis === 'strap' && !a.earthBolt) || (axis === 'earthBolt' && a.strap))
        return this.block('请检查铜带与连接螺丝')
      if (
        (axis === 'cables' && !(a.plugA && a.plugB)) ||
        ((axis === 'plugA' || axis === 'plugB') && a.cables)
      )
        return this.block('请检查插头与线束位置')
    }
    if (axis === 'outside' && this.emptyTravel && to !== 1) return this.block('请先将空柜推进机构摇回原位')
    return true
  }

  private setAccessoryTarget(axis: Accessory, to: number) {
    if (!this.allowsAccessory(axis, to)) return false
    if (axis === 'outside') {
      this.crank = this.emptyTravel
      if (to > 0) this.freeReturned = false
    }
    this.goals[axis] = to
    return this.clearBlock()
  }

  door = 0
  target = 0
  press = 0
  pressMiddle = 0
  pressLower = 0
  private emptyTravel = 0
  crank = 0
  latchLeft = 0
  latchLeftTarget = 0
  // Both handles share one linkage. Keep separate pose channels for the two pivots.
  get latchRight() {
    return this.latchLeft
  }
  get latchRightTarget() {
    return this.latchLeftTarget
  }
  interlock = 0
  interlockTarget = 0
  closeStroke = 0
  private closing = false
  private stopping = false
  breaker = 0
  breakerTarget = 0
  trip = 0
  tripHeld = false
  ground = 0
  groundTarget = 0
  core = 0
  coreTarget = 0

  heldButton: ButtonId | null = null
  private pressing = new Set<ButtonId>()
  blockedReason = ''
  // Standard course preserves its authored sequence. Free observation uses the mechanical stop.
  #teachingMode = false
  get teachingMode() { return this.#teachingMode }
  set teachingMode(value: boolean) { this.#teachingMode = value }

  get held() {
    return this.heldButton === 'upper'
  }
  set held(value: boolean) {
    if (value) this.heldButton = 'upper'
    else if (this.heldButton === 'upper') this.heldButton = null
  }

  get moving() {
    return this.target !== this.door
  }

  get anyMoving() {
    return (
      this.freeReturn ||
      keys.some((k) => this.service[k] !== this.goals[k]) ||
      this.target !== this.door ||
      this.latchLeftTarget !== this.latchLeft ||
      this.interlockTarget !== this.interlock ||
      this.pressing.size > 0 ||
      this.press !== Number(this.heldButton === 'upper') ||
      this.pressMiddle !== Number(this.heldButton === 'middle') ||
      this.pressLower !== Number(this.heldButton === 'lower') ||
      this.trip !== Number(this.tripHeld) ||
      this.closing ||
      this.closeStroke > 0 ||
      this.stopping ||
      this.breakerTarget !== this.breaker ||
      this.groundTarget !== this.ground ||
      this.coreTarget !== this.core
    )
  }

  private block(reason: string) {
    this.blockedReason = reason
    return false
  }

  private clearBlock() {
    this.blockedReason = ''
    return true
  }

  pressButton(which: ButtonId | null) {
    if (which === this.heldButton) return
    this.heldButton = which
    this.blockedReason = ''
    if (!which) return
    this.pressing.add(which)
    if (which === 'lower') {
      this.blockedReason = '复位按钮仅示意按压与回弹'
    } else if (this.secondaryPower !== '已上电') {
      this.blockedReason =
        this.secondaryPower === '转动中'
          ? '请等待低压旋钮停稳'
          : this.core !== 1 || this.coreTarget !== 1
            ? '低压未上电，小车未在工作位停稳'
            : '低压未上电，请将顶部旋钮转至上电位'
    } else {
      this.setBreaker(which === 'upper' ? 1 : 0)
    }
  }

  cancelPresses() {
    this.heldButton = null
    this.pressing.clear()
    this.press = this.pressMiddle = this.pressLower = 0
  }

  setLatch(_side: 'left' | 'right', value: number) {
    const v = Math.min(1, Math.max(0, value))
    if (v > 0 && !this.doorUnlocked) return this.block('请先完成下部机械解锁和顶部电气解锁')
    if (v < 1 && (this.door > 0 || this.target > 0)) {
      return this.block('前门处于开启状态，请先关闭前门后再压下门手把')
    }
    this.latchLeftTarget = v
    return this.clearBlock()
  }

  toggleLatch(side: 'left' | 'right') {
    return this.setLatch(side, this.latchLeftTarget > 0.5 ? 0 : 1)
  }

  private rodHome(axis: 'lowerRod' | 'topRod') {
    return this.service[axis] === 0 && this.goals[axis] === 0
  }

  private get doorUnlocked() {
    return doorLocks.every((k) => this.service[k] === 1 && this.goals[k] === 1)
  }

  toggle() {
    if (this.moving || this.heldButton !== null) return false
    if (
      keys.some(
        (k) =>
          !doorLocks.some((lock) => lock === k) &&
          k !== 'groundTool' &&
          k !== 'breakerTool' &&
          (this.service[k] || this.goals[k]),
      )
    )
      return this.block('请先推回小车并收轨')
    if (this.door && (this.core || this.coreTarget)) return this.block('请先将小车退回隔离位，再关闭前门')
    const next = this.target < 0.5 ? 1 : 0
    if (this.target === 0.08) {
      this.target = 1
      return this.clearBlock()
    }
    if (next === 1) {
      if (this.core > 0 || this.coreTarget > 0) {
        return this.block('闭锁生效：真空本体未隔离，请先退回隔离位')
      }
      if (this.interlock > 0 || this.interlockTarget > 0) {
        return this.block('闭锁生效：右侧门联锁处于运行闭锁位，请先切至隔离解锁位')
      }
      if (!this.doorUnlocked || this.latchLeft < 1 || this.latchLeftTarget !== 1) {
        return this.block('闭锁生效：请先解下锁、顶部锁，再抬起左右门手把')
      }
    }
    this.target = next
    return this.clearBlock()
  }

  setInterlock(value: number) {
    const v = Math.min(1, Math.max(0, value))
    if (v > 0) {
      if (this.door > 0 || this.target > 0) {
        return this.block('闭锁生效：前门未关闭，禁止切入右侧运行联锁')
      }
      if (!this.rodHome('lowerRod')) return this.block('请先复位下部闭锁杆')
      if (this.ground < 1 || this.groundTarget < 1) {
        return this.block('闭锁生效：接地刀闸尚未分闸，禁止切入运行联锁位')
      }
    } else if (this.breaker > 0 || this.breakerTarget > 0) {
      return this.block('闭锁生效：断路器处于合闸位，请先分闸或拨动停止手柄')
    }
    this.interlockTarget = v
    return this.clearBlock()
  }

  toggleInterlock() {
    return this.setInterlock(this.interlockTarget > 0.5 ? 0 : 1)
  }

  setBreaker(value: number) {
    const v = Math.min(1, Math.max(0, value))
    if (
      v > 0 &&
      (this.interlock < 1 || this.interlockTarget < 1 || this.service.outside || this.goals.outside)
    ) {
      return this.block('闭锁生效：垂直联锁销未落槽，请先将下联锁盘切至运行位')
    }
    if (v > 0 && this.core !== this.coreTarget) {
      return this.block('闭锁生效：本体正在移动，请等待本体停稳后再合闸')
    }
    if (v > 0 && this.core !== 1) {
      return this.block('闭锁生效：本体未到插入端点，禁止合闸')
    }
    if (v && (this.stopping || this.tripHeld || this.trip)) return this.block('请等待停止拨杆复位')
    if (!v) this.closing = false
    this.breakerTarget = v
    return this.clearBlock()
  }

  manualClose() {
    if (this.service.breakerTool !== 1) return this.block('请先长按断路器合闸轴，装入长柄')
    if (!this.toolIdle('breakerTool')) return this.block('请等待断路器及手柄停稳')
    if (this.breaker) return this.block('已合闸，点击停止拨杆分闸')
    if (!this.setBreaker(1)) return false
    this.closing = true
    return true
  }

  manualStop() {
    if (this.stopping || this.trip) return this.block('请等待停止拨杆复位')
    this.closing = false
    this.stopping = true
    return this.clearBlock()
  }

  operateGround(to = this.groundTarget > 0.5 ? 0 : 1) {
    if (this.service.groundTool !== 1) return this.block('请先长按接地操作轴装入手柄')
    if (!this.toolIdle('groundTool')) return this.block('请等待地刀及手柄停稳')
    return this.setGround(to)
  }

  // A slider sets the position under the pointer. Buttons still animate to their targets.
  slide(axis: 'ground' | 'core', value: number) {
    if (!Number.isFinite(value)) return this.block('行程位置无效')
    if (axis === 'ground') {
      if (!this.operateGround(value)) return false
      this.ground = this.groundTarget
    } else {
      if (!this.moveCore(value)) return false
      this.core = this.crank = this.coreTarget
    }
    return true
  }

  toggleBreaker() {
    return this.setBreaker(this.breakerTarget > 0.5 ? 0 : 1)
  }

  setTrip(held: boolean) {
    if (held) this.closing = false
    this.tripHeld = held
    if (held && (this.breaker > 0 || this.breakerTarget > 0)) {
      this.breakerTarget = 0
    }
    this.blockedReason = ''
  }

  setGround(value: number) {
    const v = Math.min(1, Math.max(0, value))
    if (v < 1) {
      if (this.emptyTravel) return this.block('请先将空柜推进机构摇回原位，再合接地刀闸')
      if (this.core > 0 || this.coreTarget > 0) {
        return this.block('闭锁生效：真空本体未退回隔离位，禁止合接地刀闸')
      }
      if (this.interlock > 0 || this.interlockTarget > 0) {
        return this.block('闭锁生效：右侧联锁处于运行位，禁止合接地刀闸')
      }
    }
    this.groundTarget = v
    return this.clearBlock()
  }

  toggleGround() {
    return this.setGround(this.groundTarget > 0.5 ? 0 : 1)
  }

  get emptyCabinet() {
    return this.door === 1 && this.target === 1 && this.service.outside === 1 && this.goals.outside === 1
  }

  get drive() {
    return this.emptyCabinet ? this.emptyTravel : this.core
  }

  get openDrive() {
    return (
      this.door === 1 &&
      this.target === 1 &&
      this.doorUnlocked &&
      this.latchLeft === 1 &&
      this.latchLeftTarget === 1 &&
      !this.service.outside &&
      !this.goals.outside &&
      !this.service.rack &&
      !this.goals.rack
    )
  }

  get driveBlock() {
    if (this.breakerTarget || this.breaker) return '断路器未完全分闸，请在分闸完成后再移动本体'
    if (this.emptyCabinet) {
      if (this.interlock || this.interlockTarget) return '请先解除右侧运行联锁'
    } else if (!this.openDrive) {
      if (this.service.outside || this.goals.outside || this.service.rack || this.goals.rack)
        return '摇把未接合，请先推回小车并收轨'
      if (this.door || this.target || this.latchLeft || this.latchLeftTarget)
        return '摇把未接合，请关门并压下两侧手把'
      if (!this.rodHome('lowerRod')) return '推进受限，请复位下部闭锁杆'
      if (!this.rodHome('topRod')) return '推进受限，请复位顶部闭锁杆'
    }
    if (this.ground !== 1 || this.groundTarget !== 1)
      return this.ground !== this.groundTarget
        ? '请等待接地刀闸动作完成'
        : this.ground
          ? '接地刀闸未完全分闸，请先分闸'
          : '接地刀闸已合闸，请先分闸'
    if (this.emptyCabinet && !this.stable) return '请等待机构停稳'
    return ''
  }

  setCore(value: number) {
    // Chapter commands and presets always use the normal mechanical sequence.
    if (this.openDrive) return this.block('教学操作需先关门并复位闭锁杆')
    return this.moveCore(value)
  }

  private moveCore(value: number) {
    if (this.emptyCabinet) return this.block('小车已抽出，只能演示空柜推进机构')
    const reason = this.driveBlock
    if (reason) return this.block(reason)
    this.coreTarget = Math.min(1, Math.max(0, value))
    return this.clearBlock()
  }

  toggleCore() {
    return this.moveCore(this.coreTarget > 0.5 ? 0 : 1)
  }

  turn(delta: number, range: number) {
    const increment = delta / range
    if (this.emptyCabinet) {
      const reason = this.driveBlock
      if (reason) return this.block(reason)
      const next = this.emptyTravel + increment
      this.crank = this.emptyTravel = next < 1e-12 ? 0 : next > 1 - 1e-12 ? 1 : next
      return this.clearBlock()
    }
    if (this.door === 1 && this.driveBlock && this.stable) {
      this.crank = Math.min(1, Math.max(0, this.crank + increment))
      return this.block(this.driveBlock)
    }
    if (this.core !== this.coreTarget) return this.block('请等待小车停稳')
    // A whole number of turns can leave floating-point residue at the stop.
    const next = this.core + increment
    if (!this.moveCore(next < 1e-12 ? 0 : next > 1 - 1e-12 ? 1 : next)) return false
    this.core = this.crank = this.coreTarget
    return true
  }

  private rodStroke(axis: 'lowerRod' | 'topRod', value: number) {
    const obstructed = axis === 'topRod'
      ? this.service.topKnob < 1 || this.goals.topKnob < 1
      : this.interlock > 0 || this.interlockTarget > 0
    return obstructed ? Math.min(value, 0.45) : value
  }

  advance(seconds: number, showPeak = false) {
    const approach = (x: number, to: number, duration: number, dt: number) =>
      x < to ? Math.min(to, x + dt / duration) : Math.max(to, x - dt / duration)
    let changed = false
    const step = (current: number, to: number, duration: number, dt = seconds) => {
      const next = approach(current, to, duration, dt)
      if (next !== current) changed = true
      return next
    }
    // A tap can start and end between frames. Finish its downstroke even after release.
    // On slow displays keep one sample at the peak without slowing unrelated mechanisms.
    const rebound = (elapsed: number, duration: number) =>
      showPeak ? 1 : 1 - Math.min(1, elapsed / duration)
    const press = (id: ButtonId, current: number) => {
      const held = this.heldButton === id
      if (!this.pressing.has(id)) return step(current, Number(held), 0.12)
      const down = step(current, 1, 0.12)
      if (down < 1) return down
      this.pressing.delete(id)
      const next = held ? 1 : rebound(Math.max(0, seconds - (1 - current) * 0.12), 0.12)
      if (next !== current) changed = true
      return next
    }
    const doorContact = !this.teachingMode && (this.service.topRod > 0 || this.service.lowerRod > 0)
    const doorGoal = this.target === 0 && doorContact ? 0.08 : this.target
    this.door = step(this.door, doorGoal, 0.95)
    if (this.target === 0 && doorContact && this.door <= 0.08 && this.door > 0) {
      this.door = 0.08
      this.target = 0.08
      this.blockedReason = this.service.topRod > 0
        ? '上部闭锁杆挡住门扇，请将杆端退回'
        : '下部闭锁杆挡住门扇，请将杆端退回'
    }

    this.press = press('upper', this.press)
    this.pressMiddle = press('middle', this.pressMiddle)
    this.pressLower = press('lower', this.pressLower)
    this.latchLeft = step(this.latchLeft, this.latchLeftTarget, 0.42)
    this.interlock = step(this.interlock, this.interlockTarget, 0.55)
    // Only the time after the trigger point contributes to contact travel and spring return.
    const delay = this.closing ? (1 - this.closeStroke) * 0.4 : this.stopping ? (1 - this.trip) * 0.14 : 0
    const remaining = Math.max(0, seconds - delay)
    if (this.closing && seconds >= delay) {
      this.closing = false
      this.closeStroke = rebound(remaining, 0.28)
      changed = true
    } else this.closeStroke = step(this.closeStroke, Number(this.closing), this.closing ? 0.4 : 0.28)
    if (this.stopping && seconds >= delay) {
      this.stopping = false
      this.breakerTarget = 0
      this.trip = rebound(remaining, 0.14)
      changed = true
    } else this.trip = step(this.trip, Number(this.tripHeld || this.stopping), 0.14)
    this.breaker = step(this.breaker, this.breakerTarget, 0.4, remaining)
    this.ground = step(this.ground, this.groundTarget, 0.72)
    this.core = step(this.core, this.coreTarget, 1.05)
    // A click releases the remaining connections in two stages. A drag follows the pointer immediately.
    let cartTime = seconds
    const preparing = !!this.cartPreparation
    if (preparing) {
      for (const stage of [fasteners, leads]) {
        let duration = 0
        for (const key of stage) {
          duration = Math.max(duration, (1 - this.service[key]) * 0.55)
          this.service[key] = step(this.service[key], 1, 0.55, cartTime)
        }
        cartTime = Math.max(0, cartTime - duration)
      }
    }
    const returnTime = Math.max(0, seconds - this.service.outside * 1.8)
    for (const key of keys) {
      if (preparing && connections.includes(key)) continue
      if (this.freeReturn && automaticReconnect.some((stage) => stage.includes(key))) continue
      const requested = key === 'lowerRod' || key === 'topRod'
        ? this.rodStroke(key, this.goals[key])
        : this.goals[key]
      this.service[key] = step(
        this.service[key],
        requested,
        key === 'outside' ? 1.8 : key === 'rack' ? 1.15 : 0.65,
        key === 'outside' ? cartTime : seconds,
      )
      if ((key === 'lowerRod' || key === 'topRod') && requested < this.goals[key] && this.service[key] >= requested) {
        this.goals[key] = requested
        this.blockedReason = key === 'topRod'
          ? '顶部闭锁杆挡住了：请将顶部旋钮缺口对准后继续，或反向退回'
          : '下部闭锁杆挡住了：请将右侧下盘缺口对准后继续，或反向退回'
      }
    }
    if (this.cartReconnecting) {
      let time = returnTime
      for (const stage of automaticReconnect) {
        let duration = 0
        for (const key of stage) {
          this.goals[key] = 0
          duration = Math.max(duration, this.service[key] * 0.65)
          this.service[key] = step(this.service[key], 0, 0.65, time)
        }
        if (duration > time) break
        time -= duration
      }
      this.freeReturn = automaticReconnect.some((stage) => stage.some((key) => this.service[key] > 0))
    }
    if (!this.service.boltL && !this.service.boltR) this.freeReturned = false
    if ((!this.door && !this.latchLeft) || (this.openDrive && !this.driveBlock)) this.crank = this.core
    if (this.target === 0.08) {
      this.blockedReason = this.service.topRod > 0
        ? '上部闭锁杆挡住门扇，请将杆端退回'
        : '下部闭锁杆挡住门扇，请将杆端退回'
    }
    return changed
  }

  snapshot(): PoseState {
    return {
      service: { ...this.service },
      secondaryPowered: this.secondaryPower === '已上电',
      door: this.door,
      press: this.press,
      pressMiddle: this.pressMiddle,
      pressLower: this.pressLower,
      crank: this.crank,
      latchLeft: this.latchLeft,
      latchRight: this.latchRight,
      interlock: this.interlock,
      closeStroke: this.closeStroke,
      breaker: this.breaker,
      trip: this.trip,
      ground: this.ground,
      core: this.core,
      drive: this.drive,
    }
  }

  reset() {
    const teachingMode = this.teachingMode
    this.service = { ...accessories }
    this.goals = { ...accessories }
    this.freeReturned = this.freeReturn = false
    this.door = this.target = 0
    this.cancelPresses()
    this.emptyTravel = this.crank = 0
    this.latchLeft = this.latchLeftTarget = 0
    this.interlock = this.interlockTarget = 0
    this.closing = this.stopping = false
    this.closeStroke = 0
    this.breaker = this.breakerTarget = 0
    this.trip = 0
    this.tripHeld = false
    this.ground = this.groundTarget = 0
    this.core = this.coreTarget = 0
    this.blockedReason = ''
    this.teachingMode = teachingMode
  }
}
