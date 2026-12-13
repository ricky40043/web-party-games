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
