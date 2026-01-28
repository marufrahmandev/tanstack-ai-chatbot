'use client'

import { useEffect, useState, useRef } from 'react'
import { fetchServerSentEvents, useChat } from '@tanstack/ai-react'
import { clientTools } from '@tanstack/ai-client'
import { updateCounterToolDef } from '@/routes/api/chat'

// Client-side wrapper for the counter tool.
// Cast the callback to `any` to satisfy the current tool typings.
const updateCounterTool = updateCounterToolDef.client(
  ((args: unknown) => {
    const { count, reloadPage } = (args as { count?: number; reloadPage?: boolean }) ?? {}
    const countValue = count ?? 0;
    console.log('count', countValue)
    localStorage.setItem('counter', countValue.toString())

    // Always reload the page after updating counter to see the effects
    // The reloadPage parameter can override this if explicitly set to false
    if (reloadPage !== false) {
      setTimeout(() => {
        window.location.reload()
      }, 2000)
    }

    return { success: true }
  }) as any,
)

// Component to format text nicely with lists, tables, code blocks, and proper spacing
function FormattedText({ content }: { content: string }) {
  const lines = content.split('\n')
  const elements: React.ReactNode[] = []
  let currentList: string[] = []
  let listType: 'ordered' | 'unordered' | null = null
  let inCodeBlock = false
  let codeBlockLanguage = ''
  let codeBlockContent: string[] = []
  let inTable = false
  let tableRows: string[][] = []
  let tableHeaders: string[] = []

  const flushList = () => {
    if (currentList.length > 0) {
      if (listType === 'ordered') {
        elements.push(
          <ol key={`list-${elements.length}`} className="list-decimal list-inside mb-3 space-y-1 ml-4">
            {currentList.map((item, idx) => (
              <li key={idx} className="pl-2">{formatInlineMarkdown(item)}</li>
            ))}
          </ol>
        )
      } else {
        elements.push(
          <ul key={`list-${elements.length}`} className="list-disc list-inside mb-3 space-y-1 ml-4">
            {currentList.map((item, idx) => (
              <li key={idx} className="pl-2">{formatInlineMarkdown(item)}</li>
            ))}
          </ul>
        )
      }
      currentList = []
      listType = null
    }
  }

  const flushCodeBlock = () => {
    if (codeBlockContent.length > 0) {
      const code = codeBlockContent.join('\n')
      elements.push(
        <pre
          key={`code-${elements.length}`}
          className="bg-slate-50 rounded-lg p-4 mb-3 overflow-x-auto border border-slate-200"
        >
          <code className={`text-sm ${codeBlockLanguage ? `language-${codeBlockLanguage}` : ''}`}>
            {code}
          </code>
        </pre>
      )
      codeBlockContent = []
      codeBlockLanguage = ''
    }
  }

  const flushTable = () => {
    if (tableRows.length > 0 && tableHeaders.length > 0) {
      elements.push(
        <div key={`table-${elements.length}`} className="overflow-x-auto mb-3">
          <table className="min-w-full border-collapse border border-slate-200">
            <thead>
              <tr className="bg-slate-50">
                {tableHeaders.map((header, idx) => (
                  <th key={idx} className="border border-slate-200 px-4 py-2 text-left font-semibold text-slate-900">
                    {formatInlineMarkdown(header.trim())}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.map((row, rowIdx) => (
                <tr key={rowIdx} className={rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                  {row.map((cell, cellIdx) => (
                    <td key={cellIdx} className="border border-slate-200 px-4 py-2 text-slate-900">
                      {formatInlineMarkdown(cell.trim())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      tableRows = []
      tableHeaders = []
    }
  }

  // Format inline markdown (support **bold** only to avoid formatting glitches)
  const formatInlineMarkdown = (text: string): React.ReactNode => {
    if (!text || typeof text !== 'string') return text

    // Use a simpler approach: find all **bold** patterns and replace them
    const parts: React.ReactNode[] = []
    let lastIndex = 0
    let keyCounter = 0

    // Match **bold** patterns (non-greedy)
    const boldRegex = /\*\*(.+?)\*\*/g
    let match: RegExpExecArray | null

    while ((match = boldRegex.exec(text)) !== null) {
      // Add text before the match
      if (match.index > lastIndex) {
        parts.push(
          <span key={`text-${keyCounter++}`}>
            {text.substring(lastIndex, match.index)}
          </span>
        )
      }

      // Add the bold text (without the ** markers)
      parts.push(
        <strong key={`bold-${keyCounter++}`} className="font-semibold">
          {match[1]}
        </strong>
      )

      lastIndex = match.index + match[0].length
    }

    // Add remaining text after last match
    if (lastIndex < text.length) {
      parts.push(
        <span key={`text-${keyCounter++}`}>
          {text.substring(lastIndex)}
        </span>
      )
    }

    // If no matches found, return original text
    if (parts.length === 0) {
      return text
    }

    return <>{parts}</>
  }

  lines.forEach((line, idx) => {
    const trimmed = line.trim()

    // Check for code block start/end
    const codeBlockMatch = trimmed.match(/^```(\w*)$/)
    if (codeBlockMatch) {
      if (inCodeBlock) {
        flushCodeBlock()
        inCodeBlock = false
      } else {
        flushList()
        flushTable()
        inCodeBlock = true
        codeBlockLanguage = (codeBlockMatch[1] || '').trim()
      }
      return
    }

    if (inCodeBlock) {
      codeBlockContent.push(line)
      return
    }

    // Check for table row
    if (trimmed.includes('|') && trimmed.split('|').length >= 3) {
      const cells = trimmed.split('|').map(cell => cell.trim()).filter(cell => cell !== '')

      // Check if it's a separator row (e.g., |---|---|)
      if (cells.every(cell => /^:?-+:?$/.test(cell))) {
        // Skip separator row
        return
      }

      if (!inTable) {
        flushList()
        inTable = true
        tableHeaders = cells
      } else {
        tableRows.push(cells)
      }
      return
    } else if (inTable) {
      flushTable()
      inTable = false
    }

    // Check for ordered list (1., 2., etc.)
    const orderedMatch = trimmed.match(/^(\d+)\.\s+(.+)$/)
    if (orderedMatch && orderedMatch[2]) {
      if (listType !== 'ordered') {
        flushList()
        listType = 'ordered'
      }
      currentList.push(orderedMatch[2])
      return
    }

    // Check for unordered list (-, *, •)
    const unorderedMatch = trimmed.match(/^[-*•]\s+(.+)$/)
    if (unorderedMatch && unorderedMatch[1]) {
      if (listType !== 'unordered') {
        flushList()
        listType = 'unordered'
      }
      currentList.push(unorderedMatch[1])
      return
    }

    // Not a list item - flush current list and add paragraph
    flushList()

    if (trimmed === '') {
      elements.push(<div key={`br-${idx}`} className="h-2" />)
    } else {
      elements.push(
        <p key={`p-${idx}`} className="mb-2 leading-relaxed whitespace-pre-wrap break-words">
          {formatInlineMarkdown(trimmed)}
        </p>
      )
    }
  })

  flushList()
  flushCodeBlock()
  flushTable()

  return (
    <div className="prose prose-sm max-w-none prose-indigo prose-headings:text-slate-900 prose-p:text-slate-800 prose-li:text-slate-800 select-text">
      {elements}
    </div>
  )
}

export function Chat() {
  const [input, setInput] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)

  // Load messages from localStorage synchronously on client side
  // Since this is a 'use client' component, we can safely access localStorage
  const [allMessages, setAllMessages] = useState<any[]>(() => {
    if (typeof window === 'undefined') return []

    const saved = localStorage.getItem('chatMessages')
    if (!saved) return []

    try {
      return JSON.parse(saved)
    } catch (error) {
      console.error('Failed to parse chatMessages from localStorage', error)
      return []
    }
  })

  const { messages, sendMessage, isLoading } = useChat({
    connection: fetchServerSentEvents('/api/chat'),
    tools: clientTools(updateCounterTool),
    // Hydrate the chat hook with any messages we restored from localStorage
    initialMessages: allMessages as any,
  })

  // Keep localStorage in sync with the latest messages from the chat hook
  useEffect(() => {
    if (messages.length === 0) return

    const byId = new Map<string, any>()

    // Merge in latest messages from the hook (they are the source of truth)
    for (const msg of messages as any[]) {
      if (msg?.id) {
        // Clean message before storing - remove messages with null content that have no tool calls
        const cleaned = { ...msg }

        // For assistant messages with null content, only keep if they have tool calls or parts
        if (cleaned.role === 'assistant' && cleaned.content === null) {
          const hasToolCalls = cleaned.toolCalls && Array.isArray(cleaned.toolCalls) && cleaned.toolCalls.length > 0
          const hasParts = cleaned.parts && Array.isArray(cleaned.parts) && cleaned.parts.length > 0

          // Skip storing assistant messages with null content and no tool calls/parts
          if (!hasToolCalls && !hasParts) {
            continue
          }
        }

        byId.set(msg.id, cleaned)
      }
    }

    const merged = Array.from(byId.values())
    localStorage.setItem('chatMessages', JSON.stringify(merged))
    setAllMessages(merged)
  }, [messages])

  // Always use live messages from useChat for display (they update during streaming)
  // The messages from useChat will include initialMessages on first render
  const displayMessages = messages as any[]

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (input.trim() && !isLoading) {
      sendMessage(input)
      setInput('')
    }
  }

  // Helper to check if message has any visible content
  const hasAnyVisibleContent = (message: any) => {
    // Always show user messages
    if (message.role === 'user') return true

    // Check if assistant message has visible content
    const hasParts = Array.isArray(message.parts) && message.parts.length > 0
    if (hasParts) {
      // Check if any part has visible content
      return message.parts.some((part: any) => {
        if (part.type === 'thinking') return true
        if (part.type === 'tool-result' || part.type === 'tool-call') return false
        if (part.type === 'text' && typeof part.content === 'string') {
          return part.content.trim().length > 0
        }
        return false
      })
    }
    // Check direct content
    if (typeof message.content === 'string' && message.content.trim().length > 0) {
      return true
    }
    return false
  }

  // Filter messages - show user messages and assistant messages with content
  const visibleMessages = displayMessages.filter((message: any) => {
    if (!message || !message.role) return false

    // Always show user messages
    if (message.role === 'user') return true

    // For assistant messages, only show if they have visible content or are currently streaming
    if (message.role === 'assistant') {
      const isLastMessage = displayMessages.length > 0 &&
        message.id === displayMessages[displayMessages.length - 1]?.id
      const isStreaming = isLoading && isLastMessage

      // Show if streaming or has visible content
      return isStreaming || hasAnyVisibleContent(message)
    }

    return false
  })

  // Auto-scroll to bottom when messages change or when loading state changes
  useEffect(() => {
    const scrollToBottom = () => {
      if (messagesEndRef.current) {
        messagesEndRef.current.scrollIntoView({
          behavior: 'smooth',
          block: 'end'
        })
      }
    }

    // Small delay to ensure DOM is updated
    const timeoutId = setTimeout(scrollToBottom, 100)

    return () => clearTimeout(timeoutId)
  }, [visibleMessages, isLoading])

  // Also scroll on initial load
  useEffect(() => {
    if (messagesContainerRef.current && visibleMessages.length > 0) {
      const timeoutId = setTimeout(() => {
        if (messagesEndRef.current) {
          messagesEndRef.current.scrollIntoView({
            behavior: 'smooth',
            block: 'end'
          })
        }
      }, 300)
      return () => clearTimeout(timeoutId)
    }
  }, [visibleMessages.length]) // Only on mount or when messages first appear

  return (
    <div className="flex flex-col h-screen max-h-screen overflow-hidden bg-gradient-to-br from-slate-50 via-white to-indigo-50">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center shadow-md">
              <span className="text-xs font-semibold text-white">AI</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-semibold text-slate-900">
                  TanStack AI Assistant
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-500/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Online
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-600">
                Ask questions, run tools, and manage your demo data in a single chat.
              </p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-500">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span>Connected to json-server demo API</span>
          </div>
        </div>
      </header>

      {/* Messages */}
      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto p-3 sm:p-4 md:p-6 scroll-smooth"
        style={{
          scrollBehavior: 'smooth',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        <div className="max-w-4xl mx-auto space-y-4">
          {visibleMessages.map((message: any) => {
            // Handle messages with parts array
            const hasParts = Array.isArray(message.parts) && message.parts.length > 0
            const visibleParts = hasParts
              ? message.parts.filter((part: any) => {
                if (part.type === 'thinking') return true
                if (part.type === 'tool-result' || part.type === 'tool-call')
                  return false
                if (part.type === 'text' && typeof part.content === 'string') {
                  return part.content.trim().length > 0
                }
                return false
              })
              : []

            // For messages without parts but with direct content, create a synthetic part
            const textContent = !hasParts && typeof message.content === 'string'
              ? message.content
              : null

            // Check if this is the last message and currently streaming
            const isLastMessage = visibleMessages.length > 0 &&
              message.id === visibleMessages[visibleMessages.length - 1]?.id
            const isStreaming = isLoading && isLastMessage && message.role === 'assistant'

            // Always show the message bubble, even if empty (it might be streaming)

            return (
              <div
                key={message.id || Math.random()}
                className={`flex items-end gap-3 ${message.role === 'assistant'
                  ? 'justify-start'
                  : 'justify-end'
                  }`}
              >
                {/* Avatar */}
                {message.role === 'assistant' && (
                  <div className="flex-shrink-0">
                    <div className="h-9 w-9 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center shadow-md">
                      <span className="text-xs font-semibold text-white">AI</span>
                    </div>
                  </div>
                )}

                <div className={`flex max-w-[85%] sm:max-w-[75%] md:max-w-[65%] flex-col ${message.role === 'assistant' ? 'items-start' : 'items-end'}`}>
                  <div className="mb-1 flex items-center gap-2 text-[11px] uppercase tracking-wide">
                    <span
                      className={`font-semibold ${message.role === 'assistant'
                        ? 'text-slate-600'
                        : 'text-slate-500'
                        }`}
                    >
                      {message.role === 'assistant' ? 'Assistant' : 'You'}
                    </span>
                  </div>

                  <div
                    className={`w-full rounded-2xl px-4 py-3 shadow-lg border ${message.role === 'assistant'
                      ? 'bg-white border-slate-200 text-slate-900'
                      : 'bg-gradient-to-r from-indigo-600 to-purple-600 border-indigo-200 text-white'
                      }`}
                  >
                    {hasParts ? (
                      visibleParts.length > 0 ? (
                        visibleParts.map((part: any, idx: number) => {
                          // Show thinking parts with subtle styling
                          if (part.type === 'thinking') {
                            return (
                              <div
                                key={idx}
                                className="text-xs text-indigo-400 italic mb-2 border-l-2 border-indigo-200 pl-2 bg-indigo-50 rounded py-1"
                              >
                                💭 Thinking: {part.content}
                              </div>
                            )
                          }

                          // Format text parts nicely
                          if (
                            part.type === 'text' &&
                            typeof part.content === 'string'
                          ) {
                            return (
                              <FormattedText key={idx} content={part.content} />
                            )
                          }

                          return null
                        })
                      ) : isStreaming ? (
                        // Show placeholder while streaming
                        <div className="text-gray-400 italic">...</div>
                      ) : (
                        // Show all parts even if filtered, in case there's content we're missing
                        message.parts.map((part: any, idx: number) => {
                          if (part.type === 'thinking') {
                            return (
                              <div
                                key={idx}
                                className="text-xs text-indigo-400 italic mb-2 border-l-2 border-indigo-200 pl-2 bg-indigo-50 rounded py-1"
                              >
                                💭 Thinking: {part.content}
                              </div>
                            )
                          }
                          if (part.type === 'text' && typeof part.content === 'string') {
                            return (
                              <FormattedText key={idx} content={part.content} />
                            )
                          }
                          return null
                        })
                      )
                    ) : textContent ? (
                      <FormattedText content={textContent} />
                    ) : isStreaming ? (
                      // Show placeholder while streaming
                      <div className="text-slate-500 italic">...</div>
                    ) : (
                      // Fallback: show message content if available
                      message.content ? (
                        <FormattedText content={String(message.content)} />
                      ) : null
                    )}
                  </div>
                </div>
              </div>
            )
          })}
          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-lg">
                <div className="flex items-center space-x-2">
                  <div className="flex space-x-1">
                    <div className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce"></div>
                    <div
                      className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce"
                      style={{ animationDelay: '0.1s' }}
                    ></div>
                    <div
                      className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce"
                      style={{ animationDelay: '0.2s' }}
                    ></div>
                  </div>
                  <span className="text-xs text-slate-600 font-medium">
                    Assistant is typing...
                  </span>
                </div>
              </div>
            </div>
          )}
          {/* Invisible element at the bottom for scrolling reference */}
          <div ref={messagesEndRef} className="h-1" />
        </div>
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-slate-200 bg-white/80 backdrop-blur-sm p-3 sm:p-4 flex-shrink-0"
      >
        <div className="max-w-4xl mx-auto flex gap-2 sm:gap-3 items-end">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type a message..."
            className="flex-1 px-4 py-2.5 sm:py-3 rounded-xl bg-white text-slate-900 placeholder:text-slate-500 border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all text-sm sm:text-base shadow-sm"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className="px-6 sm:px-8 py-2.5 sm:py-3 bg-gradient-to-r from-indigo-500 to-purple-500 text-white rounded-xl font-medium shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all text-sm sm:text-base hover:scale-[1.02] active:scale-[0.99]"
          >
            Send
          </button>
        </div>
      </form>
    </div>
  )
}
