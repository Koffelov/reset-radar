# Reset Radar

[Открыть прогноз](https://koffelov.github.io/reset-radar/) · [История постов](https://koffelov.github.io/reset-radar/#history) · [Проверки GitHub Actions](https://github.com/Koffelov/reset-radar/actions/workflows/radar.yml)

Русскоязычный календарь сбросов лимитов Codex. Показывает внеплановые сбросы по сообщениям в X и обычные сбросы из личного расписания. Проект независимый. OpenAI не гарантирует эти прогнозы.

## Как читать календарь

Нажмите на день, чтобы увидеть причину прогноза и ссылку на оригинал.

- **Анонсирован** означает, что автор назвал срок. Таймер показывает, сколько осталось до него. Сброс может произойти раньше или позже.
- **Состоялся** означает, что о выполнении сообщили в посте. Полезно проверить, для каких тарифов это верно. Указано время публикации подтверждения.
- **Возможен** означает оценку. Если в посте указан только день, показываем возможное окно. Если автор упомянул серию ежедневных сбросов, два сброса уже прошли и ещё один объявлен, допускаем продолжение на один день без точного часа.
- **Нет данных** означает, что подходящего поста пока нет.

Даты зависят от часового пояса посетителя. Например, [Тибо написал](https://x.com/thsottiaux/status/2136995950824673692) вечером 26 декабря 2026 года в Калифорнии. Указанный им срок соответствует 28 декабря в 03:00 в Москве и 10:00 во Владивостоке. Предыдущий сброс Plus и следующий анонс в этом сообщении учитываются отдельно.

## Мои сбросы

В блоке «Еженедельный сброс» нажмите «Настроить» и укажите ближайшие даты из [Codex](https://chatgpt.com/codex/settings/usage). Пятичасовой сброс можно пропустить. После указанного времени следующая недельная дата рассчитывается прибавлением семи суток и помечается как оценка. Новый пятичасовой период не предполагается автоматически.

Если на компьютере есть Python 3.12+ и выполнен вход в Codex CLI, запустите [open_radar.pyw](open_radar.pyw) двойным щелчком или командой `python open_radar.pyw`. При каждом запуске скрипт читает даты через [account/rateLimits/read](https://developers.openai.com/codex/app-server/), затем открывает сайт в браузере. Для проверки без запуска браузера используйте `python -B open_radar.pyw --check`.

В адрес после знака `#` попадают только доступные даты. Браузер считывает фрагмент и убирает его из адресной строки. GitHub Pages не получает фрагмент с датами. Настройки хранятся в localStorage данного браузера. Их можно удалить кнопкой «Очистить». Для обмена ссылкой используйте [обычный адрес](https://koffelov.github.io/reset-radar/).

## Мониторинг

- На 17-й минуте каждого часа запланирован запуск [рабочего процесса](.github/workflows/radar.yml). Возможны задержки GitHub Actions. Открытая страница запрашивает свежую сводку раз в пять минут.
- [Сборщик](monitor/feeds.py) читает публичные посты [Тибо](https://x.com/thsottiaux), [OpenAI Developers](https://x.com/OpenAIDevs) и [OpenAI](https://x.com/OpenAI) через RSS ruf.st с резервом на Sotwe. Проверяет автора, идентификатор и время, пропускает репосты. Зеркала могут пропускать ответы и задерживать посты.
- [Правила](monitor/rules.py) распознают английские формулировки, сроки и отмены. Некоторые сообщения из начальной подборки разобраны вручную с учётом контекста. Новая формулировка может быть пропущена или неверно истолкована. Посты в истории пересказаны по-русски.
- [Обновление](monitor/update.py) сохраняет до 120 подходящих постов за последние 90 дней. При недоступности источника остаётся предыдущая сводка с предупреждением. Если предыдущая опубликованная сводка недоступна на плановой проверке, публикация останавливается, чтобы не потерять историю.
- GitHub Pages получает только содержимое `web/`. При изменении истории или раз в неделю плановая проверка сохраняет актуальную копию `web/data.json` в репозиторий. При необходимости запустите **Actions → Reset Radar → Run workflow**.

## Локальный запуск

Нужны Python 3.12+ с базой часовых поясов IANA и Node.js 22+ для тестов календаря. На Windows при отсутствии часовых поясов установите пакет `tzdata`.

```sh
python -B -m unittest discover -s test
node --test test/forecast.test.mjs
python -B -m monitor.update
python -B -m http.server 8792 --bind 127.0.0.1 --directory web
```

Откройте http://127.0.0.1:8792/ в браузере. Локальное обновление записывает публичные данные в `web/data.json`.

## Оформление

Шрифт Onest распространяется по [лицензии OFL](web/assets/onest-OFL.txt). Аватары авторов загружаются с pbs.twimg.com.

<details>
<summary>Промпт для иллюстрации главного экрана</summary>

[Панорама](web/assets/valley.webp) создана встроенным инструментом ImageGen и сохранена в формате WebP.

Use case: illustration-story. A panoramic 3:1 WIDE banner, 2400 by 800, horizontal full-bleed pixel art landscape for a beautiful web dashboard. Generate the artwork alone, NO typography, NO UI, NO borders. Crisp intentional premium retro 16-bit pixel art, visible perfectly square chunky pixels, stepped edges, clean silhouettes, beautifully art-directed, polished upbeat summer morning. Composition is very asymmetric. LEFT 48 percent is very quiet pale powder-blue sky fading to near white with just a hint of mist and pale silhouettes in the very bottom 10 percent. This is negative space for text to be added later. On the RIGHT side only, at 77 percent across the picture, an adorable original little white and electric cobalt-blue chibi robot mascot with a big white boxy rounded head, a thin antenna with a small glowing bright yellow ball, dark navy glass visor, two bright cyan pixel eyes, tiny blue ear disks, white articulated stubby arms and legs, a vivid blue little scarf blowing to the right. The cute robot sits facing left on the edge of a sunlit grassy rocky cliff, dangling its two boots and looking out across the valley, hands resting on its sides. A few lovely tiny bright yellow four-point pixel stars sparkle in the air near its head. Make the character a strong focal point about 58% of canvas height with clear deep midnight-blue pixel outlines, well inside the frame. The hero and all dark objects are confined to the right 43%. Right foreground ledge is dotted with grass, tiny white daisies and sunny yellow flowers, a fir tree or two on the far right. Behind and below the mascot, middle and right background, layers of beautiful distant soft periwinkle and azure snow-capped mountains, mint green fir forests with a hint of a winding river far below, fading bluish atmospheric perspective into the horizon. Fluffy white pixel cumulus clouds against clear summery sky blue on the right, a couple of distant tiny birds. Sky is palest blue on the left. Restrained depth, pixel clusters and strong readable forms. Aim for cozy, bright, highly charming. No words, no signs, no letters, no watermark, no frame, no diagrams, no other characters, no gradients of black, no photorealism, no smooth vector shapes.

</details>
