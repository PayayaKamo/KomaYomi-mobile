import { describe, expect, it } from '@ohos/hypium'
import { Book, buildBook, laneCrop, pageLanes, readBookmark, stepPanel } from '../main/ets/generated/lib/harmonyBook'
import { ReadingSpot, noteLabel, promptLanguage, readPosition, readSpots, spotNotes, toggleSpot } from '../main/ets/store/ReadingSpots'

// Synthetic packed project. Run the exact TypeScript sources staged for the HAP in Ark.
function fixture(): Book {
  const manifest = `{
    "schemaVersion": 2, "storageMode": "packaged",
    "inventory": {
      "volumes": [{"volume":"卷一","chapters":[{"chapter":"01","pages":4}]}],
      "images": [
        {"volume":"卷一","chapter":"01","lang":"ja","name":"ja.png","pageIndex":3,"asset":"assets/a.png"},
        {"volume":"卷一","chapter":"01","lang":"zh","name":"zh.png","pageIndex":3,"asset":"assets/b.png"},
        {"volume":"卷一","chapter":"01","lang":"ja","name":"ja.png","pageIndex":0,"asset":"assets/a.png"}
      ]
    }
  }`
  const config = `{
    "langOrder":["zh","ja"],
    "volumes":{"卷一":{"chapters":{"01":{"order":[3,2,1,0],"excluded":[1]}}}}
  }`
  const pages: Record<string, string> = {
    'pages/卷一/01/3.json': `{
      "schemaVersion":4,
      "panels":[{"id":"p","rect":{"x":0.5,"y":0,"w":0.5,"h":0.25}}],
      "notes":[{"id":"n","text":"単語","scope":"panel","panelId":"p","anchor":{"lang":"ja","x":0.75,"y":0.125}}]
    }`,
    'pages/卷一/01/0.json': '{"panels":[{"id":"q","rect":{"x":0,"y":0,"w":1,"h":1}}]}'
  }
  const assets: Record<string, string> = {
    'assets/a.png': 'file://app/a.png',
    'assets/b.png': 'file://app/b.png'
  }
  return buildBook(manifest, config, pages, assets, '测试工程')
}

export default function testsuite(): void {
  describe('KomaYomiReader', () => {
    it('ordersTranslatedPages', 0, () => {
      const book = fixture()
      const chapter = book.chapters[0]
      expect(book.name).assertEqual('测试工程')
      expect(book.pageCount).assertEqual(3)
      expect(chapter.pages[0].index).assertEqual(3)
      expect(chapter.languages.join(',')).assertEqual('zh,ja')
      expect(pageLanes(chapter, 2, -1, '')[1].uri).assertEqual('file://app/a.png')
    })

    it('navigatesAcrossMissingPanels', 0, () => {
      const chapter = fixture().chapters[0]
      expect(stepPanel(chapter, 0, 0, 1)?.page).assertEqual(2)
      expect(stepPanel(chapter, 2, 0, -1)?.page).assertEqual(0)
      expect(stepPanel(chapter, 2, 0, 1)).assertNull()
    })

    it('keepsPinsAlignedOnResize', 0, () => {
      const lanes = pageLanes(fixture().chapters[0], 0, 0, '')
      expect(lanes[0].pins.length).assertEqual(0)
      expect(lanes[1].pins[0].u).assertEqual(0.5)
      expect(lanes[1].pins[0].v).assertEqual(0.5)
      expect(laneCrop(lanes[1], 160, 320, 0.5).x).assertEqual(-160)
      expect(laneCrop(lanes[1], 320, 160, 0.5).height).assertEqual(160)
    })

    it('validatesBookmarks', 0, () => {
      const book = fixture()
      const mark = readBookmark(book, '{"chapter":0,"page":0,"panel":0,"language":"ja"}')
      expect(mark?.language).assertEqual('ja')
      expect(mark?.panel).assertEqual(0)
      expect(readBookmark(book, '{"chapter":0,"page":4}')).assertUndefined()
    })

    it('separatesPageAndPanelSpots', 0, () => {
      const page: ReadingSpot = { chapter: 0, page: 0, panel: -1, language: '', stacked: true }
      const panel: ReadingSpot = { chapter: 0, page: 0, panel: 0, language: 'ja', stacked: false }
      const original = toggleSpot([], page)
      const both = toggleSpot(original, panel)
      expect(original.length).assertEqual(1)
      expect(both.length).assertEqual(2)
      expect(both[0].panel).assertEqual(0)
      const after = toggleSpot(both, { chapter: 0, page: 0, panel: 0, language: 'zh', stacked: true })
      expect(after.length).assertEqual(1)
      expect(after[0].panel).assertEqual(-1)
    })

    it('restoresLayoutAndSkipsBrokenOrDuplicateSpots', 0, () => {
      const book = fixture()
      const stacked = '{"chapter":0,"page":0,"panel":0,"language":"","stacked":true}'
      const old = '{"chapter":0,"page":2,"panel":-1,"language":"ja"}'
      const values = [stacked, '{', '{"chapter":0,"page":8}', old, stacked]
      const marks = readSpots(book, values)
      expect(marks.length).assertEqual(2)
      expect(marks[0].stacked).assertTrue()
      expect(marks[0].panel).assertEqual(0)
      expect(marks[1].language).assertEqual('ja')
      expect(readPosition(book, old)?.stacked).assertFalse()
      expect(readPosition(book, 'null')).assertUndefined()
    })

    it('choosesAvailableEditionAndFiltersPracticeNotes', 0, () => {
      const chapter = fixture().chapters[0]
      const mark: ReadingSpot = { chapter: 0, page: 0, panel: 0, language: '', stacked: true }
      expect(promptLanguage(chapter, mark)).assertEqual('zh')
      mark.language = 'ja'
      expect(promptLanguage(chapter, mark)).assertEqual('ja')
      mark.page = 2
      mark.language = 'zh'
      expect(promptLanguage(chapter, mark)).assertEqual('ja')
      const page = chapter.pages[0]
      expect(spotNotes(page, 0)[0].text).assertEqual('単語')
      expect(noteLabel(page, page.notes[0])).assertEqual('第 1 格  ·  背景知识')
      page.notes[0].panelId = 'different-panel'
      expect(spotNotes(page, 0).length).assertEqual(0)
      expect(spotNotes(page, -1).length).assertEqual(1)
    })
  })
}
