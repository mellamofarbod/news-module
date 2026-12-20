import { useEffect } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

const extensions = [StarterKit];
const textOptions = { blockSeparator: '\n\n' };

const content = (text: string) => ({
  type: 'doc',
  content: text.split(/\n{2,}/).map(line => ({
    type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [],
  })),
});

export default function DraftEditor({ body, change }: { body: string; change: (value: string) => void }) {
  const editor = useEditor({
    // This lazy editor can be rendered by Suspense before it commits.
    immediatelyRender: false,
    extensions,
    content: content(body),
    editorProps: { attributes: { dir: 'auto', role: 'textbox', 'aria-label': 'متن خبر' } },
    onUpdate: ({ editor }) => {
      if (!editor.isDestroyed) change(editor.getText(textOptions));
    },
  });
  useEffect(() => {
    if (editor && !editor.isDestroyed && editor.getText(textOptions) !== body) {
      editor.commands.setContent(content(body), { emitUpdate: false });
    }
  }, [editor, body]);
  return <EditorContent editor={editor} className="draft-editor" />;
}
