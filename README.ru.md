# ASCII Motion Core

[English](README.md) · **Русский**

Движок редактора ASCII Motion превращает изображения и видео в анимацию из символов прямо в браузере. Можно выбрать набор символов, сохранить исходные цвета и кистью отметить участки для эффектов. Движок работает на WebGL 2 и подключается к вашему интерфейсу.

## Сборка

Понадобятся Node.js 24 или новее и npm. Выполните команды в корне проекта.

```sh
npm ci
npm run build
```

Скопируйте `dist/ascii-motion.js` в папку с JavaScript-модулем приложения.

## Анимация изображения

Пример превращает фотографию в сетку шириной 100 символов и добавляет волну. Передайте в `animateImage(canvas, file)` свободный элемент `canvas` и файл изображения типа `File`.

<details>
<summary>Показать пример на JavaScript</summary>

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

</details>

Для запуска используйте `const stop = await animateImage(canvas, file)`. Вызовите `stop()`, чтобы остановить анимацию и освободить ресурсы.

## Управление

| Задача | API |
| --- | --- |
| Отрисовать кадр на отметке 2 секунды | `scene.draw(2)` |
| Включить монохромный режим | `scene.configure({ palette: 'mono' })` |
| Нарисовать маску эффекта | `scene.brush(stroke)` |
| Управлять воспроизведением | `clock.pause()`, `clock.seek(2)`, `clock.play()` |
| Загрузить и освободить источник | `decode(file, signal)`, `release(source)` |

Для видео после декодирования вызовите `source.play()`. См. [настройки сцены](src/engine.ts) и [параметры кисти](src/mask.ts).

**Дополнительно — анализ изображений.** Запустите [buildVision()](build-vision.mjs) в Node.js. Функция загрузит модели через `curl` и проверит их контрольные суммы. Передайте полученный код воркера в `analyzer(code)` в браузере. Используйте только доверенный код. Для обычной отрисовки модели не нужны.
