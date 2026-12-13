# content.video · 视频图层

> 源文件 `content.video.model.json`（结构定义）。本文是它的人读版；改字段请改同名 JSON。

视频作为内容：与图片同级，占块的一块区域。PPTX 里视频是 <p:pic> + videoFile 关系，回写时按 content.video 生成；poster 用来在没有播放时显示首帧。

| 字段 | 类型 | 必填 | 说明 |
|---|---|:--:|---|
| `type` | `video` | ✓ | 固定 `video` |
| `src` | string | ✓ | 媒体目录内的文件名。 |
| `poster` | string |  | 封面图文件名；不写则由浏览器取首帧。 |
| `autoplay` | boolean |  | 进入该页时自动播放。缺省 false。 |
| `loop` | boolean |  | 循环播放。缺省 false。 |

