import { common } from '@kit.AbilityKit'
import { util } from '@kit.ArkTS'
import { BusinessError, zlib } from '@kit.BasicServicesKit'
import { fileIo as fs, fileUri, picker, statfs } from '@kit.CoreFileKit'
import { Book, buildBook } from '../generated/lib/harmonyBook'

export interface ProjectSummary {
  id: string
  name: string
  importedAt: number
  pageCount: number
  imageCount: number
}

export interface OpenProject {
  summary: ProjectSummary
  book: Book
}

const PROJECT_ID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i
const MAX_BYTES = 1024 * 1024 * 1024
const MAX_METADATA = 32 * 1024 * 1024
const MAX_ENTRIES = 16000

function checkSize(bytes: number, free: number): void {
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > MAX_BYTES) {
    throw new Error('工程为空或超过 1 GiB 的导入上限。')
  }
  if (bytes > free) {
    throw new Error('可用空间不足，请腾出空间后重试。')
  }
}

async function unpack(uri: string, directory: string): Promise<void> {
  // zlib needs a sandbox path ending in .zip. Never use a picked name as a path.
  const archive = directory + '/source.zip'
  try {
    const source = await fs.open(uri, fs.OpenMode.READ_ONLY)
    try {
      checkSize((await fs.stat(source.fd)).size, await statfs.getFreeSize(directory))
      await fs.copyFile(source.fd, archive)
    } finally {
      await fs.close(source)
    }
    checkSize(await zlib.getOriginalSize(archive), await statfs.getFreeSize(directory))
    const content = directory + '/content'
    await fs.mkdir(content)
    await zlib.decompressFile(archive, content)
    await fs.unlink(archive)
  } catch (error) {
    const code = (error as BusinessError).code
    if (code === 900003) throw new Error('无法解压工程，请检查 .mnproj 文件是否完整。')
    if (code) throw new Error('无法读取或解压所选文件（' + code + '）。')
    throw error as Error
  }
}

// Walk one directory at a time. Only normal files under the extracted root can
// supply an image URI, even if the manifest refers to a path outside the project.
async function readBook(root: string, fallbackName: string, finalRoot: string = root): Promise<Book> {
  const assets: Record<string, string> = {}
  const pages: Record<string, string> = {}
  let manifest = ''
  let config = '{}'
  let count = 0
  let bytes = 0
  let metadata = 0
  try {
    const pending: string[] = ['']
    for (let i = 0; i < pending.length; i++) {
      const prefix = pending[i]
      const names = await fs.listFile(root + '/' + prefix, { listNum: MAX_ENTRIES - count + 1 })
      count += names.length
      if (count > MAX_ENTRIES) {
        throw new Error('工程内的文件和目录超过 16000 个。')
      }
      for (const name of names) {
        if (name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
          throw new Error('工程中含有无效的路径。')
        }
        const key = prefix + name
        const path = root + '/' + key
        const info = await fs.lstat(path)
        if (info.isDirectory()) {
          pending.push(key + '/')
          continue
        }
        if (!info.isFile()) {
          throw new Error('工程中含有链接或不支持的文件。')
        }
        bytes += info.size
        if (bytes > MAX_BYTES) {
          throw new Error('解压后的工程超过 1 GiB。')
        }
        if (key.startsWith('assets/')) {
          // Resolve permanent URIs up front. The staging directory is renamed after validation.
          assets[key] = fileUri.getUriFromPath(finalRoot + '/' + key)
        } else if (key === 'manifest.json' || key === 'config/library.json' ||
          (key.startsWith('pages/') && key.endsWith('.json'))) {
          metadata += info.size
          if (metadata > MAX_METADATA) {
            throw new Error('工程配置和页面数据超过 32 MiB。')
          }
          const json = await fs.readText(path)
          if (key === 'manifest.json') {
            manifest = json
          } else if (key === 'config/library.json') {
            config = json
          } else {
            pages[key] = json
          }
        }
      }
    }
  } catch (error) {
    const code = (error as BusinessError).code
    if (code) throw new Error('无法读取工程内的文件（' + code + '）。')
    throw error as Error
  }
  if (!manifest) {
    throw new Error('找不到 manifest.json，请选择有效的 .mnproj 工程。')
  }
  return buildBook(manifest, config, pages, assets, fallbackName)
}

export class ProjectStore {
  private context: common.UIAbilityContext
  private root: string

  constructor(context: common.UIAbilityContext) {
    this.context = context
    this.root = context.filesDir + '/projects'
  }

  private path(id: string): string {
    if (!PROJECT_ID.test(id)) {
      throw new Error('无效的工程编号。')
    }
    return this.root + '/' + id
  }

  private async hasRoot(): Promise<boolean> {
    try {
      return await fs.access(this.root)
    } catch (error) {
      if ((error as BusinessError).code === 13900002) return false
      throw error as Error
    }
  }

  private async summary(id: string): Promise<ProjectSummary> {
    let data: ProjectSummary
    try {
      data = JSON.parse(await fs.readText(this.path(id) + '/summary.json')) as ProjectSummary
    } catch {
      throw new Error('无法读取工程索引，请重新导入。')
    }
    if (data.id !== id || typeof data.name !== 'string' || !Number.isFinite(data.importedAt) ||
      !Number.isInteger(data.pageCount) || !Number.isInteger(data.imageCount)) {
      throw new Error('工程索引损坏，请重新导入。')
    }
    return data
  }

  async list(): Promise<ProjectSummary[]> {
    const projects: ProjectSummary[] = []
    if (!await this.hasRoot()) {
      return projects
    }
    let ids: string[]
    try {
      ids = await fs.listFile(this.root)
    } catch {
      throw new Error('无法读取书库目录。')
    }
    for (const id of ids) {
      if (PROJECT_ID.test(id)) {
        try {
          projects.push(await this.summary(id))
        } catch {
          // Keep other books accessible and allow deletion of a damaged import.
          projects.push({ id, name: '无法读取的工程', importedAt: 0, pageCount: 0, imageCount: 0 })
        }
      }
    }
    return projects.sort((a, b) => b.importedAt - a.importedAt)
  }

  async pick(): Promise<OpenProject | null> {
    const dialog = new picker.DocumentViewPicker(this.context)
    let selected: string[]
    try {
      selected = await dialog.select({ maxSelectNumber: 1, fileSuffixFilters: ['KomaYomi|.mnproj'] })
    } catch {
      throw new Error('无法打开文件选择器，请稍后重试。')
    }
    if (!selected.length) {
      return null
    }
    const name = new fileUri.FileUri(selected[0]).name
    if (!/\.mnproj$/i.test(name)) {
      throw new Error('请选择 .mnproj 工程文件。')
    }
    // Keep partial imports in the cache. Publish only after checking the index.
    const id = util.generateRandomUUID()
    const stage = this.context.cacheDir + '/import-' + id
    try {
      if (!await this.hasRoot()) await fs.mkdir(this.root)
      await fs.mkdir(stage)
    } catch {
      throw new Error('无法建立本地工程目录，请检查可用空间。')
    }
    try {
      await unpack(selected[0], stage)
      const book = await readBook(stage + '/content', name.replace(/\.mnproj$/i, ''), this.path(id) + '/content')
      const summary: ProjectSummary = {
        id, name: book.name, importedAt: Date.now(), pageCount: book.pageCount, imageCount: book.imageCount
      }
      const index = stage + '/summary.json'
      const payload = JSON.stringify(summary)
      const file = await fs.open(index, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY)
      try {
        await fs.write(file.fd, payload)
      } finally {
        await fs.close(file)
      }
      if (await fs.readText(index) !== payload) {
        throw new Error('无法保存完整的工程索引，请检查剩余空间。')
      }
      await fs.rename(stage, this.path(id))
      return { summary, book }
    } catch (error) {
      try {
        await fs.rmdir(stage)
      } catch {
        // If the system already reclaimed the cache, keep the original import error.
      }
      if ((error as BusinessError).code) throw new Error('工程写入失败，请检查剩余空间。')
      throw error as Error
    }
  }

  async open(id: string): Promise<OpenProject> {
    const summary = await this.summary(id)
    const book = await readBook(this.path(id) + '/content', summary.name)
    return { summary, book }
  }

  async remove(id: string): Promise<void> {
    const directory = this.path(id)
    try {
      await fs.rmdir(directory)
    } catch {
      throw new Error('无法删除本地副本，请稍后重试。')
    }
  }
}
