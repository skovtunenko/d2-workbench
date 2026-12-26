# Лавина запросов к базе

Популярный ключ в кэше истёк. Все, кто его читал, в один миг идут в базу за одним и тем же значением. По-английски это называется cache stampede.

## Где возникает

Пока ключ жив, база отдыхает. В момент, когда он истёк, кэш перестаёт её закрывать.

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
  }
}
direction: right
users: 1000 запросов {style.multiple: true}
cache: Кэш {shape: cylinder}
db: База {shape: cylinder}

users -> cache: читают один ключ
cache -> users: ключ жив {style.stroke-dash: 4}
cache -> db: ключ истёк, идут все 1000 {
  style.animated: true
  style.stroke-width: 4
}
```

## Что происходит по шагам

Каждый запрос видит пустой кэш и не знает о соседях. Поэтому каждый считает значение сам.

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
  }
}
layout: sequence
a: Запрос A
b: Запрос B
cache: Кэш
db: База

a -> cache: получить ключ
cache -> a: пусто {style.stroke-dash: 4}
b -> cache: получить ключ
cache -> b: пусто {style.stroke-dash: 4}
a -> db: тяжёлый запрос
b -> db: тот же тяжёлый запрос
db -> a: значение {style.stroke-dash: 4}
db -> b: значение {style.stroke-dash: 4}
```

## Как чинят

Первый запрос идёт в базу, остальные ждут его ответ. В Go для этого есть пакет `singleflight`.

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
  }
}
direction: down
users: 1000 запросов {style.multiple: true}
gate: Один ключ, один поход {
  code: |go
    v, err, _ := group.Do(key, func() (any, error) {
        return db.Load(ctx, key)
    })
  |
}
db: База {shape: cylinder}
note: |md
  **Граница решения**

  - работает внутри одного процесса
  - 20 серверов дадут до 20 походов
  - для всех сразу нужна блокировка в общем кэше
|

users -> gate: ждут вместе
gate -> db: 1 запрос {style.stroke-width: 4}
note -> gate: {style.stroke-dash: 4}
```

## Что выбрать

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
  }
}
direction: down
start: Сколько ключей истекает разом? {shape: diamond}
many: Много ключей
one: Один горячий ключ
jitter: Случайная добавка к сроку жизни
stale: Можно показать старое значение? {shape: diamond}
swr: Отдать старое, обновить в фоне
flight: Один поход, остальные ждут

start -> many -> jitter
start -> one -> stale
stale -> swr: да
stale -> flight: нет
```

## Где стоит защита

Склейка запросов живёт внутри процесса сервиса. Значок ссылки у блока «Сервис» открывает его устройство на отдельной доске.

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
  }
}
direction: right
app: Сервис {
  link: layers.app
  tooltip: "Внутри: как один процесс склеивает запросы"
}
cache: Общий кэш {shape: cylinder}
db: База {shape: cylinder}
app -> cache: читает
app -> db: идёт при промахе

layers: {
  app: {
    direction: right
    handler: Обработчик
    group: "singleflight.Group" {tooltip: "Один поход на ключ внутри процесса"}
    loader: Загрузчик
    handler -> group: "Do(key)"
    group -> loader: первый вызов
    group -> handler: остальные ждут {style.stroke-dash: 4}
  }
}
```

## Источники

- [Пакет singleflight](https://pkg.go.dev/golang.org/x/sync/singleflight), прочитано 2026-12-23
