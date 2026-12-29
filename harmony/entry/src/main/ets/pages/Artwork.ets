import { Crop, Lane, NotePin, laneCrop } from '../generated/lib/harmonyBook'

@Component
export struct Artwork {
  @Require lane: Lane = {
    key: '', uri: '', label: '', rect: null, offset: { x: 0, y: 0, scale: 1 }, pins: []
  }
  onPin: (id: string) => void = () => {}
  @State widthVp: number = 1
  @State heightVp: number = 1
  @State aspect: number = 1
  @State loaded: boolean = false
  @State failed: boolean = false
  @State scaleFactor: number = 1
  @State dx: number = 0
  @State dy: number = 0
  private initialScale: number = 1
  private initialX: number = 0
  private initialY: number = 0

  private reset(): void {
    this.scaleFactor = 1
    this.dx = 0
    this.dy = 0
  }

  private pan(value: number, content: number, viewport: number): number {
    const limit = Math.max(0, (this.scaleFactor * content - viewport) / 2)
    return Math.min(limit, Math.max(-limit, value))
  }

  // The image and every pin read current geometry after layout or image decoding.
  private get crop(): Crop {
    return laneCrop(this.lane, this.widthVp, this.heightVp, this.aspect)
  }

  @Builder
  private imageFrame() {
    Stack({ alignContent: Alignment.TopStart }) {
      Image(this.lane.uri)
        .objectFit(ImageFit.Fill)
        .width(this.crop.imageWidth).height(this.crop.imageHeight)
        .position({ x: this.crop.x, y: this.crop.y })
        .onComplete(event => {
          if (event && event.width > 0 && event.height > 0) {
            this.aspect = event.width / event.height
            this.loaded = true
          }
        })
        .onError(() => { this.failed = true })
      ForEach(this.lane.pins, (pin: NotePin) => {
        Text(pin.notes.length > 1 ? pin.notes.length.toString() : '•')
          .width(26).height(26).textAlign(TextAlign.Center).fontColor('#10141B')
          .fontSize(16).fontWeight(FontWeight.Bold).borderRadius(13)
          .backgroundColor('#FFD180').border({ width: 1.5, color: '#FFFFFF' })
          .position({
            x: Math.max(0, Math.min(this.crop.width - 26, pin.u * this.crop.width - 13)),
            y: Math.max(0, Math.min(this.crop.height - 26, pin.v * this.crop.height - 13))
          })
          .accessibilityText('查看笔记')
          .onClick(() => { this.onPin(pin.notes[0].id) })
      }, (pin: NotePin) => pin.key)
    }
    .width(this.crop.width).height(this.crop.height).clip(true).opacity(this.loaded ? 1 : 0)
    .scale({ x: this.scaleFactor, y: this.scaleFactor })
    .translate({ x: this.dx, y: this.dy })
  }

  build() {
    Column() {
      Text(this.lane.label + (this.scaleFactor > 1 ? '  ' + Math.round(this.scaleFactor * 100) + '%' : ''))
        .fontSize(12).fontColor('#AFC7FF').maxLines(1).height(28)
      Stack() {
        if (!this.lane.uri || this.failed) {
          Text('缺图').fontSize(14).fontColor('#9AA6B8')
        } else {
          this.imageFrame()
          if (!this.loaded) {
            LoadingProgress().width(28).height(28).color('#7AA2FF')
          }
        }
      }
      .width('100%').layoutWeight(1).clip(true)
      .onAreaChange((_old, area) => {
        this.widthVp = Number(area.width)
        this.heightVp = Number(area.height)
        this.reset()
      })
      .gesture(GestureGroup(GestureMode.Parallel,
        PinchGesture()
          .onActionStart(() => { this.initialScale = this.scaleFactor })
          .onActionUpdate(event => {
            this.scaleFactor = Math.max(1, Math.min(5, this.initialScale * event.scale))
            this.dx = this.pan(this.dx, this.crop.width, this.widthVp)
            this.dy = this.pan(this.dy, this.crop.height, this.heightVp)
          }),
        PanGesture({ fingers: 1 })
          .onActionStart(() => { this.initialX = this.dx; this.initialY = this.dy })
          .onActionUpdate(event => {
            this.dx = this.pan(this.initialX + event.offsetX, this.crop.width, this.widthVp)
            this.dy = this.pan(this.initialY + event.offsetY, this.crop.height, this.heightVp)
          }),
        TapGesture({ count: 2 }).onAction(() => { this.reset() })
      ))
    }.layoutWeight(1).width('100%').height('100%').backgroundColor('#10141B').borderRadius(10).clip(true)
  }
}
