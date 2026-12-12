import base from './playwright.star-voyage.config'
export default {...base,testMatch:'rhythm-capture.spec.ts',timeout:90000,outputDir:'test-results/rhythm-capture',use:{...base.use,trace:'retain-on-failure' as const}}
