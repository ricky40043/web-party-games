import type { Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter'

export default class MediaProgress implements Reporter {
  private total = 0
  private passed = 0
  private failed = 0

  onBegin(_config: unknown, suite: Suite) {
    this.total = suite.allTests().length
  }

  onTestBegin(test: TestCase) {
    console.log(`[錄製 ${this.passed + this.failed + 1}/${this.total}] ${test.title}`)
  }

  onTestEnd(_test: TestCase, result: TestResult) {
    if (result.status === 'passed') this.passed++
    if (result.status === 'failed' || result.status === 'timedOut') this.failed++
    console.log(`[進度] 成功 ${this.passed}，失敗 ${this.failed}，剩餘 ${this.total - this.passed - this.failed}`)
  }

  printsToStdio() { return true }
}
