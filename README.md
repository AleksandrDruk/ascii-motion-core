# ASCII Motion Core

Привет! Я [Александр](https://github.com/AleksandrDruk) 👋

Мне нравится, когда сначала видишь рябь на воде, а потом приглядываешься и замечаешь, что вся вода собрана из точек, букв и тильд `~`.

Для таких экспериментов я разработал **ASCII Motion** — редактор, который превращает фото и видео в анимацию из символов.

Здесь лежит его движок без интерфейса. Он работает прямо в браузере на WebGL 2. Можно сохранить цвета фотографии, собрать свой алфавит или кистью добавить ветер только там, где растёт трава.

## Давай попробуем

Понадобятся Node.js 24 или новее и npm. В папке проекта выполни две команды.

```sh
npm ci
npm run build
```

После сборки появится файл `dist/ascii-motion.js`. Положи его рядом с JavaScript-модулем своего приложения.

## Добавим волну 🌊

Возьми любимую фотографию. Передай в `animateImage(canvas, file)` свободный элемент `canvas` и фотографию в виде объекта `File`. По изображению из символов пройдёт лёгкая волна.

```js
import { prepare, timeline } from './ascii-motion.js'

export async function animateImage(canvas, file) {
  const image = await createImageBitmap(file)
  const columns = 100
  const rows = Math.max(1, Math.round(columns * 6 * image.height / (10 * image.width)))
  let scene
  try {
    scene = prepare(canvas, image, {
      columns, rows, cellWidth: 6, cellHeight: 10,
      adaptive: true,
      effects: ['wave'],
      strength: 0.6,
    })
    scene.draw(0)
    const clock = timeline(seconds => scene.draw(seconds))
    clock.play()
    return () => {
      clock.dispose()
      scene.dispose()
      image.close()
    }
  } catch (error) {
    scene?.dispose()
    image.close()
    throw error
  }
}
```

Попробуй уменьшить `strength` с `0.6` до `0.2`, чтобы волна стала едва заметной.

Сохрани результат вызова в `const stop = await animateImage(canvas, file)`. Когда закончишь, вызови `stop()`, чтобы остановить анимацию и освободить ресурсы.

## Что ещё можно сделать

| Метод | Назначение |
| --- | --- |
| `scene.draw(seconds)` | Рисует кадр для заданного времени в секундах. |
| `scene.configure({ palette: 'mono' })` | Переключает палитру. Для возврата к цвету передайте `'original'`. |
| `scene.brush(stroke)` | Меняет маску эффекта. Координаты и радиус по умолчанию заданы в пикселях исходника. |
| `clock.pause()`, `clock.seek(2)`, `clock.play()` | Ставит анимацию на паузу, переходит к нужной секунде и продолжает воспроизведение. |
| `decode(file, signal)`, `release(source)` | Загружает изображение или видео и освобождает источник. Для видео запустите воспроизведение через `source.play()`. |

Хочешь, чтобы ветер шевелил только траву? Задай `mask: 'media'`, включи `effects: ['wind']` и закрась нужный участок через `scene.brush()` с параметром `effect: 'wind'`.

Все настройки сцены есть в [engine.ts](src/engine.ts), а параметры кисти — в [mask.ts](src/mask.ts).

## Если хочется автоматической разметки

Для примера с волной модели не нужны. Если хочешь автоматически выделять области изображения, запусти [buildVision()](build-vision.mjs) отдельно в Node.js. Эта функция скачает модели через `curl`, проверит контрольные суммы и вернёт код воркера. Передай его в `analyzer(code)` в браузере. Используй только доверенный код воркера.

Веса моделей в репозиторий не входят.
