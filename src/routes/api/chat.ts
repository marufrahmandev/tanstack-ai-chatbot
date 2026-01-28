import { chat, toServerSentEventsResponse, toolDefinition } from '@tanstack/ai'
import { anthropicText } from '@tanstack/ai-anthropic'

import { createFileRoute } from '@tanstack/react-router'
import z from 'zod'

export const Route = createFileRoute('/api/chat')({
  server: { handlers: { POST } },
})

export async function POST({ request }: { request: Request }) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return new Response(
      JSON.stringify({
        error: 'ANTHROPIC_API_KEY not configured',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      },
    )
  }

  let messages
  try {
    const body = await request.json()
    messages = body.messages || []

    // Clean and filter messages - remove messages with null content that have no tool calls
    // Assistant messages with null content but tool calls are valid (they're tool call messages)
    messages = messages.filter((msg: any) => {
      if (!msg || !msg.role) return false

      // Always include user messages
      if (msg.role === 'user') return true

      // Include tool messages
      if (msg.role === 'tool') return true

      // For assistant messages:
      // - Include if they have content (even if empty string, but not null)
      // - Include if they have tool calls (tool call messages have null content)
      // - Include if they have parts array
      if (msg.role === 'assistant') {
        if (msg.content !== null && msg.content !== undefined) return true
        if (msg.toolCalls && Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) return true
        if (msg.parts && Array.isArray(msg.parts) && msg.parts.length > 0) return true
        // Exclude assistant messages with null content and no tool calls/parts
        return false
      }

      return false
    })

    // Clean messages to remove extra properties that might cause issues
    messages = messages.map((msg: any) => {
      const cleaned: any = {
        role: msg.role,
      }

      // Only include content if it's not null
      if (msg.content !== null && msg.content !== undefined) {
        cleaned.content = msg.content
      }

      // Include parts if present
      if (Array.isArray(msg.parts) && msg.parts.length > 0) {
        cleaned.parts = msg.parts
      }

      // Include tool calls if present
      if (msg.toolCalls && Array.isArray(msg.toolCalls)) {
        cleaned.toolCalls = msg.toolCalls
      }

      // Include tool call ID for tool results
      if (msg.toolCallId) {
        cleaned.toolCallId = msg.toolCallId
      }

      return cleaned
    })
  } catch (error) {
    console.error('Error parsing request:', error)
    return new Response(
      JSON.stringify({ error: 'Invalid request body' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const systemMessage = {
    role: 'system',
    content:
      // Core behavior
      'You are a precise, professional assistant embedded in a demo application. ' +
      'Always answer directly, focusing on the user’s request and avoiding unnecessary commentary. ' +
      'When appropriate, use the available tools (posts, comments, todos, profile, and counter tools) to read or update data, ' +
      'briefly explaining what you did and summarising the outcome in natural language. ' +
      'After every tool call (or sequence of tool calls), you must provide a clear final assistant message describing the result. ' +
      'Never end a response with only a tool call or tool result and no assistant text.\n\n' +

      // Data accuracy
      'DATA ACCURACY GUIDELINES:\n' +
      '- Only present information that is actually returned from tools or is explicitly stated in the conversation.\n' +
      '- If a tool returns only certain fields (for example, profile with only "name"), restrict your explanation to those fields.\n' +
      '- Do not fabricate or infer additional attributes (such as email, phone, address, bio, avatar) unless they are present in the tool output.\n' +
      '- When describing database contents, ensure counts and examples match the underlying data.\n\n' +

      // Formatting
      'RESPONSE FORMATTING (MARKDOWN):\n' +
      '- Use clean, copy‑friendly Markdown (.md) for any structured output.\n' +
      '- Prefer Markdown tables for tabular data (e.g. todos, posts, comments, profile fields):\n' +
      '  | Column1 | Column2 | Column3 |\n' +
      '  |---------|---------|---------|\n' +
      '  | Value1  | Value2  | Value3  |\n' +
      '- Use ordered or unordered Markdown lists for short itemised information.\n' +
      '- Use fenced code blocks ``` for structured payloads such as JSON when that is specifically useful.\n' +
      '- Use **bold** sparingly to highlight key values (e.g. counts or important field names).\n' +
      '- When using bold for counts, do NOT repeat the same value immediately afterwards. For example, write "There are **2 posts** total in the database.", not "There are **2 posts** 2 posts total in the database.".\n' +
      '- Keep formatting consistent and professional so the user can easily read and copy the results.',
  } as const

  const stream = chat({
    adapter: anthropicText('claude-haiku-4-5'),
    messages: [systemMessage, ...messages],
    tools: [
      // Posts tools
      listPostsTool,
      addPostTool,
      editPostTool,
      deletePostTool,
      // Comments tools
      listCommentsTool,
      addCommentTool,
      editCommentTool,
      deleteCommentTool,
      // Todos tools
      listTodosTool,
      addTodoTool,
      editTodoTool,
      deleteTodoTool,
      // Profile tools
      getProfileTool,
      updateProfileTool,
      // Counter tool
      updateCounterToolDef,
    ],
  })

  return toServerSentEventsResponse(stream)
}

const API_BASE_URL = 'http://localhost:4000'

// ==================== POSTS TOOLS ====================

const listPostsToolDef = toolDefinition({
  name: 'list_posts',
  description: 'Fetch a list of posts from the database. Can filter by query parameter.',
  inputSchema: z.object({
    query: z.string().optional().describe('Optional query parameter to filter posts'),
  }),
  outputSchema: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      views: z.number(),
    }),
  ),
})

const listPostsTool = listPostsToolDef.server(async (args: any) => {
  const { query } = args as { query?: string }
  const url = new URL(`${API_BASE_URL}/posts`)
  if (query) url.searchParams.set('q', query)
  const response = await fetch(url.toString())
  if (!response.ok) throw new Error(`Failed to fetch posts: ${response.statusText}`)
  return await response.json()
})

const addPostToolDef = toolDefinition({
  name: 'add_post',
  description: 'Add a new post to the database',
  inputSchema: z.object({
    title: z.string().describe('The title of the post'),
    views: z.number().optional().describe('The number of views (defaults to 0)'),
  }),
  outputSchema: z.object({
    id: z.string(),
    title: z.string(),
    views: z.number(),
  }),
})

const addPostTool = addPostToolDef.server(async (args: any) => {
  const { title, views = 0 } = args as { title: string; views?: number }

  const postData = { title, views }
  console.log('Creating post with data:', postData)

  const response = await fetch(`${API_BASE_URL}/posts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(postData),
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error('Failed to add post:', response.status, errorText)
    throw new Error(`Failed to add post: ${response.status} ${response.statusText} - ${errorText}`)
  }

  const result = await response.json()
  console.log('Successfully created post:', result)
  return result
})

const editPostToolDef = toolDefinition({
  name: 'edit_post',
  description: 'Update an existing post in the database. The ID can be provided as a string or number.',
  inputSchema: z.object({
    id: z.union([z.string(), z.number()]).describe('The ID of the post to update (can be string or number)'),
    title: z.string().optional().describe('The new title of the post'),
    views: z.number().optional().describe('The new number of views'),
  }),
  outputSchema: z.object({
    id: z.string(),
    title: z.string(),
    views: z.number(),
  }),
})

const editPostTool = editPostToolDef.server(async (args: any) => {
  const { id, title, views } = args as { id: string | number; title?: string; views?: number }
  const postId = String(id)
  const updateData: any = {}
  if (title !== undefined) updateData.title = title
  if (views !== undefined) updateData.views = views

  if (Object.keys(updateData).length === 0) {
    throw new Error('At least one field (title or views) must be provided to update')
  }

  const response = await fetch(`${API_BASE_URL}/posts/${postId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updateData),
  })
  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Failed to update post: ${response.status} ${response.statusText} - ${errorText}`)
  }
  return await response.json()
})

const deletePostToolDef = toolDefinition({
  name: 'delete_post',
  description: 'Delete a post from the database. The ID can be provided as a string or number.',
  inputSchema: z.object({
    id: z.union([z.string(), z.number()]).describe('The ID of the post to delete (can be string or number)'),
  }),
  outputSchema: z.object({ success: z.boolean() }),
})

const deletePostTool = deletePostToolDef.server(async (args: any) => {
  const { id } = args as { id: string | number }
  const postId = String(id)

  console.log(`Deleting post ${postId}`)

  const response = await fetch(`${API_BASE_URL}/posts/${postId}`, {
    method: 'DELETE',
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error(`Failed to delete post ${postId}:`, response.status, errorText)
    throw new Error(`Failed to delete post: ${response.status} ${response.statusText} - ${errorText}`)
  }

  console.log(`Successfully deleted post ${postId}`)
  return { success: true }
})

// ==================== COMMENTS TOOLS ====================

const listCommentsToolDef = toolDefinition({
  name: 'list_comments',
  description: 'Fetch a list of comments from the database. Can filter by postId or query parameter.',
  inputSchema: z.object({
    postId: z.string().optional().describe('Optional post ID to filter comments by post'),
    query: z.string().optional().describe('Optional query parameter to filter comments'),
  }),
  outputSchema: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      postId: z.string(),
    }),
  ),
})

const listCommentsTool = listCommentsToolDef.server(async (args: any) => {
  const { postId, query } = args as { postId?: string; query?: string }
  const url = new URL(`${API_BASE_URL}/comments`)
  if (postId) url.searchParams.set('postId', postId)
  if (query) url.searchParams.set('q', query)
  const response = await fetch(url.toString())
  if (!response.ok) throw new Error(`Failed to fetch comments: ${response.statusText}`)
  return await response.json()
})

const addCommentToolDef = toolDefinition({
  name: 'add_comment',
  description: 'Add a new comment to the database. The postId can be provided as a string or number.',
  inputSchema: z.object({
    text: z.string().describe('The text content of the comment'),
    postId: z.union([z.string(), z.number()]).describe('The ID of the post this comment belongs to (can be string or number)'),
  }),
  outputSchema: z.object({
    id: z.string(),
    text: z.string(),
    postId: z.string(),
  }),
})

const addCommentTool = addCommentToolDef.server(async (args: any) => {
  const { text, postId } = args as { text: string; postId: string | number }

  // Ensure postId is a string to match db.json format
  const postIdString = String(postId)

  const commentData = {
    text,
    postId: postIdString,
  }

  console.log('Creating comment with data:', commentData)

  const response = await fetch(`${API_BASE_URL}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(commentData),
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error('Failed to add comment:', response.status, errorText)
    throw new Error(`Failed to add comment: ${response.status} ${response.statusText} - ${errorText}`)
  }

  const result = await response.json()
  console.log('Successfully created comment:', result)
  return result
})

const editCommentToolDef = toolDefinition({
  name: 'edit_comment',
  description: 'Update an existing comment in the database. The ID can be provided as a string or number.',
  inputSchema: z.object({
    id: z.union([z.string(), z.number()]).describe('The ID of the comment to update (can be string or number)'),
    text: z.string().optional().describe('The new text content of the comment'),
    postId: z.string().optional().describe('The new post ID this comment belongs to'),
  }),
  outputSchema: z.object({
    id: z.string(),
    text: z.string(),
    postId: z.string(),
  }),
})

const editCommentTool = editCommentToolDef.server(async (args: any) => {
  const { id, text, postId } = args as { id: string | number; text?: string; postId?: string }
  const commentId = String(id)
  const updateData: any = {}
  if (text !== undefined) updateData.text = text
  if (postId !== undefined) updateData.postId = postId

  if (Object.keys(updateData).length === 0) {
    throw new Error('At least one field (text or postId) must be provided to update')
  }

  const response = await fetch(`${API_BASE_URL}/comments/${commentId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updateData),
  })
  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Failed to update comment: ${response.status} ${response.statusText} - ${errorText}`)
  }
  return await response.json()
})

const deleteCommentToolDef = toolDefinition({
  name: 'delete_comment',
  description: 'Delete a comment from the database. The ID can be provided as a string or number.',
  inputSchema: z.object({
    id: z.union([z.string(), z.number()]).describe('The ID of the comment to delete (can be string or number)'),
  }),
  outputSchema: z.object({ success: z.boolean() }),
})

const deleteCommentTool = deleteCommentToolDef.server(async (args: any) => {
  const { id } = args as { id: string | number }
  const commentId = String(id)

  console.log(`Deleting comment ${commentId}`)

  const response = await fetch(`${API_BASE_URL}/comments/${commentId}`, {
    method: 'DELETE',
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error(`Failed to delete comment ${commentId}:`, response.status, errorText)
    throw new Error(`Failed to delete comment: ${response.status} ${response.statusText} - ${errorText}`)
  }

  console.log(`Successfully deleted comment ${commentId}`)
  return { success: true }
})

// ==================== TODOS TOOLS ====================

const listTodosToolDef = toolDefinition({
  name: 'list_todos',
  description: 'Fetch a list of todos from the database. Can filter by query parameter.',
  inputSchema: z.object({
    query: z.string().optional().describe('Optional query parameter to filter todos'),
  }),
  outputSchema: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      completed: z.boolean(),
    }),
  ),
})

const listTodosTool = listTodosToolDef.server(async (args: any) => {
  const { query } = args as { query?: string }
  const url = new URL(`${API_BASE_URL}/todos`)
  if (query) url.searchParams.set('q', query)
  const response = await fetch(url.toString())
  if (!response.ok) throw new Error(`Failed to fetch todos: ${response.statusText}`)
  return await response.json()
})

const addTodoToolDef = toolDefinition({
  name: 'add_todo',
  description: 'Add a new todo to the database',
  inputSchema: z.object({
    title: z.string().describe('The title of the todo'),
    completed: z.boolean().optional().describe('Whether the todo is completed (defaults to false)'),
  }),
  outputSchema: z.object({
    id: z.string(),
    title: z.string(),
    completed: z.boolean(),
  }),
})

const addTodoTool = addTodoToolDef.server(async (args: any) => {
  const { title, completed = false } = args as { title: string; completed?: boolean }

  const todoData = { title, completed }
  console.log('Creating todo with data:', todoData)

  const response = await fetch(`${API_BASE_URL}/todos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(todoData),
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error('Failed to add todo:', response.status, errorText)
    throw new Error(`Failed to add todo: ${response.status} ${response.statusText} - ${errorText}`)
  }

  const result = await response.json()
  console.log('Successfully created todo:', result)
  return result
})

const editTodoToolDef = toolDefinition({
  name: 'edit_todo',
  description: 'Update an existing todo in the database. The ID can be provided as a string or number.',
  inputSchema: z.object({
    id: z.union([z.string(), z.number()]).describe('The ID of the todo to update (can be string or number)'),
    title: z.string().optional().describe('The new title of the todo'),
    completed: z.boolean().optional().describe('The new completion status'),
  }),
  outputSchema: z.object({
    id: z.string(),
    title: z.string(),
    completed: z.boolean(),
  }),
})

const editTodoTool = editTodoToolDef.server(async (args: any) => {
  const { id, title, completed } = args as { id: string | number; title?: string; completed?: boolean }

  // Ensure ID is a string to match db.json format
  const todoId = String(id)

  const updateData: any = {}
  if (title !== undefined) updateData.title = title
  if (completed !== undefined) updateData.completed = completed

  if (Object.keys(updateData).length === 0) {
    throw new Error('At least one field (title or completed) must be provided to update')
  }

  console.log(`Updating todo ${todoId} with:`, updateData)

  const response = await fetch(`${API_BASE_URL}/todos/${todoId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updateData),
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error(`Failed to update todo ${todoId}:`, response.status, errorText)
    throw new Error(`Failed to update todo: ${response.status} ${response.statusText} - ${errorText}`)
  }

  const result = await response.json()
  console.log(`Successfully updated todo ${todoId}:`, result)
  return result
})

const deleteTodoToolDef = toolDefinition({
  name: 'delete_todo',
  description: 'Delete a todo from the database. The ID can be provided as a string or number.',
  inputSchema: z.object({
    id: z.union([z.string(), z.number()]).describe('The ID of the todo to delete (can be string or number)'),
  }),
  outputSchema: z.object({ success: z.boolean() }),
})

const deleteTodoTool = deleteTodoToolDef.server(async (args: any) => {
  const { id } = args as { id: string | number }

  // Ensure ID is a string to match db.json format
  const todoId = String(id)

  console.log(`Deleting todo ${todoId}`)

  const response = await fetch(`${API_BASE_URL}/todos/${todoId}`, {
    method: 'DELETE',
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error(`Failed to delete todo ${todoId}:`, response.status, errorText)
    throw new Error(`Failed to delete todo: ${response.status} ${response.statusText} - ${errorText}`)
  }

  console.log(`Successfully deleted todo ${todoId}`)
  return { success: true }
})

// ==================== PROFILE TOOLS ====================

const getProfileToolDef = toolDefinition({
  name: 'get_profile',
  description: 'Get the profile information from the database. Returns only the actual data stored in the database.',
  inputSchema: z.object({}),
  outputSchema: z.object({
    name: z.string(),
  }).passthrough(), // Allow additional fields if they exist in the database
})

const getProfileTool = getProfileToolDef.server(async () => {
  console.log('Fetching profile from:', `${API_BASE_URL}/profile`)
  const response = await fetch(`${API_BASE_URL}/profile`)

  if (!response.ok) {
    const errorText = await response.text()
    console.error('Failed to fetch profile:', response.status, errorText)
    throw new Error(`Failed to fetch profile: ${response.status} ${response.statusText} - ${errorText}`)
  }

  const profileData = await response.json()
  console.log('Profile data retrieved:', profileData)

  // Return only the actual data from the database
  return profileData
})

const updateProfileToolDef = toolDefinition({
  name: 'update_profile',
  description: 'Update the profile information in the database. Only updates the name field. Returns only the actual data stored in the database.',
  inputSchema: z.object({
    name: z.string().describe('The new name for the profile'),
  }),
  outputSchema: z.object({
    name: z.string(),
  }).passthrough(), // Allow additional fields if they exist in the database
})

const updateProfileTool = updateProfileToolDef.server(async (args: any) => {
  const { name } = args as { name: string }
  const response = await fetch(`${API_BASE_URL}/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  if (!response.ok) throw new Error(`Failed to update profile: ${response.statusText}`)
  return await response.json()
})

// ==================== COUNTER TOOL ====================

export const updateCounterToolDef = toolDefinition({
  name: 'set_count',
  description:
    'Set the counter value stored in the browser, and optionally reload the current page',
  inputSchema: z.object({
    count: z.number().describe('The new counter value to set'),
    reloadPage: z.boolean().optional().describe('Whether to reload the page after setting the counter'),
  }),
  outputSchema: z.object({ success: z.boolean() }),
})
