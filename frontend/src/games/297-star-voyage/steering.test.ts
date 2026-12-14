import { expect, it } from 'vitest'
import { VoyageSteering } from './steering'

function motion(angle: number, rate: number | null = null, gravity = 9.8) {
  const radians = angle * Math.PI / 180
  return {
    accelerationIncludingGravity: { x: Math.sin(radians) * gravity, y: -Math.cos(radians) * gravity, z: 0 },
    rotationRate: { alpha: rate, beta: null, gamma: null },
  }
}

it('calibrates at the current position and follows both directions across wraparound', () => {
  const steering = new VoyageSteering()
  expect(steering.sample(motion(172), 0)).toBe(0)
  for (let t = 20; t <= 140; t += 20) steering.sample(motion(-152), t)
  expect(steering.sample(motion(-152), 160)).toBeCloseTo(36, 0)
  for (let t = 180; t <= 320; t += 20) steering.sample(motion(140), t)
  expect(steering.sample(motion(140), 340)).toBeCloseTo(-32, 0)
  steering.reset()
  expect(steering.sample(motion(140), 360)).toBe(0)
})

it('can steer with gyro while flat and retains the neutral when gravity returns', () => {
  const steering = new VoyageSteering()
  expect(steering.sample(motion(0, null, 0), 0)).toBeNull()
  expect(steering.sample(motion(0, -180, 0), 20)).toBe(0)
  expect(steering.sample(motion(0, -180, 0), 120)).toBe(18)
  expect(steering.sample(motion(30, 0), 140)).toBeCloseTo(18)
  expect(steering.sample(motion(30, 0), 160)).toBeCloseTo(18)
  expect(steering.sample(motion(30, 0), 2000)).toBeCloseTo(18)
})

it('removes tap acceleration and rejects duplicate sensor stamps without snapping', () => {
  const steering = new VoyageSteering()
  steering.sample(motion(90, 0), 0)
  const spike = { ...motion(90, 0), accelerationIncludingGravity: {x:9.8,y:5,z:0}, acceleration:{x:0,y:5,z:0} }
  expect(steering.sample(spike, 16)).toBeCloseTo(0)
  expect(steering.sample(motion(150, 0), 16)).toBeCloseTo(0)
  expect(steering.sample(motion(40, 0), 15)).toBeCloseTo(0)
})

it('follows a fast wrist turn at different sample rates and resists a stationary wobble', () => {
  for (const hz of [30, 60, 120]) {
    const steering = new VoyageSteering()
    steering.sample(motion(90, 0), 0)
    for (let i=1; i<=hz; i++) {
      const roll = steering.sample(motion(90 + (i%2 ? 1.8 : -1.8), 0), i*1000/hz)!
      expect(Math.abs(roll)).toBeLessThan(.35)
    }
    for (let i=1; i<=hz/6; i++) {
      const roll = steering.sample(motion(90 + i*180/hz, -180), 1000+i*1000/hz)!
      expect(Math.abs(roll-i*180/hz)).toBeLessThan(1)
    }
  }
})

it('keeps the original neutral after a missing second of samples mid-turn', () => {
  const steering = new VoyageSteering()
  steering.sample(motion(90,0), 0)
  steering.sample(motion(68,220), 100)
  steering.sample(motion(118,-50), 1150)
  for (let t=1166;t<=1350;t+=16) steering.sample(motion(118,0),t)
  expect(steering.sample(motion(118,0),1360)).toBeCloseTo(28,0)
  for (let i=1;i<=10;i++) steering.sample(motion(118-2.8*i,175),1360+16*i)
  expect(Math.abs(steering.sample(motion(90,0),1536)!)).toBeLessThan(1)
})
