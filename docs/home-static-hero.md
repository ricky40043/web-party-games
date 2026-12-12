# Desktop static hero (navy / gold)
The approved character artwork is used as an independent WebP background. Vue controls remain functional. Desktop fine-pointer landscape layouts do not request intro videos; mobile keeps the existing video selection and interface. Music remains opt-in. Existing video files are not removed.
The homepage plays the intro video by default. Rebuild the frontend with `VITE_HOME_STATIC_HERO=true` to use the static desktop layout instead. Mobile playback is available in both builds.
Asset: original generated artwork approved in the conversation, 174124 bytes, Git blob 36ff08b6d7a65b7826fc984b5ba80115cf39704b.
The dedicated Playwright workflow covers the default static build and rollback build. Standalone preview is not a substitute for full app CI.
