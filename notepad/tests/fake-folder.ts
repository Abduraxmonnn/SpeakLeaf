// A folder in memory that behaves like the browser's folder handles.
class FakeFile {
  readonly kind = "file";
  content: Blob = new Blob([]);
  modified = 0;
  broken = false;
  constructor(readonly name: string) {}
  async getFile() {
    if (this.broken) throw new DOMException("", "NotReadableError");
    return new File([this.content], this.name, { lastModified: this.modified });
  }
  async createWritable() {
    const parts: BlobPart[] = [];
    return {
      write: async (part: BlobPart) => void parts.push(part),
      close: async () => this.set(new Blob(parts)),
      abort: async () => {},
    };
  }
  set(content: BlobPart) {
    this.content = new Blob([content]);
    this.modified = ++FakeFolder.clock;
  }
}

const missing = () => new DOMException("", "NotFoundError");

export class FakeFolder {
  static clock = Date.now();
  readonly kind = "directory";
  readonly items = new Map<string, FakeFile | FakeFolder>();
  constructor(readonly name = "root") {}

  private find(name: string) {
    return [...this.items].find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1]; // as on macOS and Windows
  }
  async getFileHandle(name: string, { create = false } = {}): Promise<FakeFile> {
    if (/[/\\:*?"<>|]|^\.|[. ]$/.test(name)) throw new TypeError("Name is not allowed.");
    let item = this.find(name);
    if (!item && create) this.items.set(name, (item = new FakeFile(name)));
    if (!item) throw missing();
    if (item.kind !== "file") throw new DOMException("", "TypeMismatchError");
    return item;
  }
  async getDirectoryHandle(name: string, { create = false } = {}): Promise<FakeFolder> {
    let item = this.find(name);
    if (!item && create) this.items.set(name, (item = new FakeFolder(name)));
    if (!item) throw missing();
    if (item.kind !== "directory") throw new DOMException("", "TypeMismatchError");
    return item;
  }
  async removeEntry(name: string) {
    const item = this.find(name);
    if (!item) throw missing();
    this.items.delete(item.name);
  }
  async *values() {
    yield* [...this.items.values()];
  }
  async *keys() {
    yield* [...this.items.keys()];
  }

  /** The item at a path such as "Notes/Trip.md". */
  at(path: string): FakeFile {
    return path.split("/").reduce<unknown>((dir, name) => (dir as FakeFolder).items.get(name), this) as FakeFile;
  }
  /** All paths with their size left out. */
  list(prefix = ""): string[] {
    return [...this.items.values()].flatMap((item) => (item.kind === "file" ? [prefix + item.name] : item.list(`${prefix}${item.name}/`))).sort();
  }
  get handle() {
    return this as unknown as FileSystemDirectoryHandle;
  }
}
