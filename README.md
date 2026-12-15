# ASCII Motion Core

Я [Александр](https://github.com/AleksandrDruk), разработчик редактора ASCII Motion. Я создал его, чтобы превращать изображения и видео в анимацию из символов и управлять движением отдельных областей кадра.

Здесь я публикую ядро редактора без графического интерфейса. Оно работает в браузере на WebGL 2. Вы передаёте изображение, холст и параметры, а ядро подбирает символы по яркости и направлению контуров. Можно сохранить исходные цвета, задать свой алфавит и анимировать отдельные участки с помощью масок.

## Сборка

Понадобятся Node.js 24 или новее и npm. В корне проекта выполните

```sh
npm ci
npm run build
```

Сборка проверяет типы и создаёт один ES-модуль `dist/ascii-motion.js`. Скопируйте его рядом с модулем своего приложения.

## Первый кадр и движение

Вызовите `animateImage(canvas, file)` в браузере. Передайте свободный элемент `canvas` и файл изображения типа `File`. Пример сохраняет пропорции исходника и добавляет лёгкую волну. Чтобы остановить анимацию и освободить ресурсы, вызовите возвращённую функцию.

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

## Управление из кода

| Метод | Назначение |
| --- | --- |
| `scene.draw(seconds)` | Рисует кадр для заданного времени в секундах. |
| `scene.configure({ palette: 'mono' })` | Переключает палитру. Для возврата к цвету передайте `'original'`. |
| `scene.brush(stroke)` | Меняет маску эффекта. Координаты и радиус по умолчанию заданы в пикселях исходника. |
| `clock.pause()`, `clock.seek(2)`, `clock.play()` | Ставит анимацию на паузу, переходит к нужной секунде и продолжает воспроизведение. |
| `decode(file, signal)`, `release(source)` | Загружает изображение или видео и освобождает источник. Для видео запустите воспроизведение через `source.play()`. |

Параметры сцены описаны в [engine.ts](src/engine.ts), форма мазка — в [mask.ts](src/mask.ts). Для эффекта ветра на выбранном участке задайте `mask: 'media'`, включите `effects: ['wind']` и нарисуйте область кистью с `effect: 'wind'`.

## Дополнительный анализ изображения

Для обычной отрисовки модели не нужны. Для автоматической разметки областей [buildVision()](build-vision.mjs) запускают отдельно в Node.js. Функция использует `curl`, загружает модели, проверяет их контрольные суммы и возвращает исходный код воркера. Передайте этот код в `analyzer(code)` в браузере. Используйте только доверенный код воркера. Веса моделей в репозиторий не входят.
