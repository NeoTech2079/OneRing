import { Router, Request, Response } from 'express';
import * as registry from './registry';
import { proxyHttpRequest, JSONRPCRequest, JSONRPCResponse } from './httpProxy';
import { proxyStdioRequest } from './stdioProxy';
import { getPluginManager } from './plugins/PluginManager';

const router = Router();

interface Tool {
  name: string;
  description?: string;
  inputSchema?: any;
}

// POST /mcp - Main MCP endpoint
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const request: JSONRPCRequest = req.body;

    // Validate JSON-RPC request
    if (!request.jsonrpc || request.jsonrpc !== '2.0') {
      res.status(400).json({
        jsonrpc: '2.0',
        id: request.id || null,
        error: {
          code: -32600,
          message: 'Invalid Request: jsonrpc version must be "2.0"',
        },
      });
      return;
    }

    if (!request.method) {
      res.status(400).json({
        jsonrpc: '2.0',
        id: request.id || null,
        error: {
          code: -32600,
          message: 'Invalid Request: method is required',
        },
      });
      return;
    }

    const method = request.method;

    // Handle initialize method
    if (method === 'initialize') {
      const response: JSONRPCResponse = {
        jsonrpc: '2.0',
        id: request.id,
        result: {
          protocolVersion: '2024-11-05',
          serverInfo: {
            name: 'OneRing MCP Hub',
            version: '1.0.0',
          },
          capabilities: {
            tools: {},
          },
        },
      };
      res.json(response);
      return;
    }

    // Handle tools/list method
    if (method === 'tools/list') {
      const servers = registry.listServers(true); // Get enabled servers only
      const allTools: Tool[] = [];

      // Fetch tools from all enabled servers (HTTP and stdio)
      for (const server of servers) {
        try {
          const toolsRequest: JSONRPCRequest = {
            jsonrpc: '2.0',
            id: `tools-list-${server.name}`,
            method: 'tools/list',
            params: {},
          };

          let toolsResponse: JSONRPCResponse;

          // Route to appropriate proxy based on server type
          if (server.type === 'http') {
            toolsResponse = await proxyHttpRequest(server, toolsRequest);
          } else if (server.type === 'stdio') {
            toolsResponse = await proxyStdioRequest(server, toolsRequest);
          } else {
            console.warn(`[MCP Hub] Unknown server type "${server.type}" for ${server.name}`);
            continue;
          }

          if (toolsResponse.result && Array.isArray(toolsResponse.result.tools)) {
            // Prefix tool names with server name to avoid collisions
            const prefixedTools = toolsResponse.result.tools.map((tool: Tool) => ({
              ...tool,
              name: `${server.name}.${tool.name}`,
              description: tool.description
                ? `[${server.name}] ${tool.description}`
                : `Tool from ${server.name}`,
            }));

            allTools.push(...prefixedTools);
          }
        } catch (error) {
          console.error(`[MCP Hub] Error fetching tools from ${server.name}:`, error);
          // Continue with other servers
        }
      }

      const response: JSONRPCResponse = {
        jsonrpc: '2.0',
        id: request.id,
        result: {
          tools: allTools,
        },
      };

      res.json(response);
      return;
    }

    // Handle tools/call method
    if (method === 'tools/call') {
      const params = request.params;

      if (!params || !params.name) {
        res.status(400).json({
          jsonrpc: '2.0',
          id: request.id,
          error: {
            code: -32602,
            message: 'Invalid params: tool name is required',
          },
        });
        return;
      }

      const toolName = params.name as string;

      // Parse server name from prefixed tool name (e.g., "archon.list_projects")
      const parts = toolName.split('.');
      if (parts.length < 2) {
        res.status(400).json({
          jsonrpc: '2.0',
          id: request.id,
          error: {
            code: -32602,
            message: `Invalid tool name format. Expected "server.tool", got "${toolName}"`,
          },
        });
        return;
      }

      const serverName = parts[0];
      const actualToolName = parts.slice(1).join('.');

      // Get the target server
      const server = registry.getServer(serverName);

      if (!server) {
        res.status(404).json({
          jsonrpc: '2.0',
          id: request.id,
          error: {
            code: -32601,
            message: `Server "${serverName}" not found`,
          },
        });
        return;
      }

      if (!server.enabled) {
        res.status(400).json({
          jsonrpc: '2.0',
          id: request.id,
          error: {
            code: -32601,
            message: `Server "${serverName}" is disabled`,
          },
        });
        return;
      }

      // Proxy the request to the target server
      const toolCallRequest: JSONRPCRequest = {
        jsonrpc: '2.0',
        id: request.id,
        method: 'tools/call',
        params: {
          name: actualToolName,
          arguments: params.arguments || {},
        },
      };

      let toolCallResponse: JSONRPCResponse;

      if (server.type === 'http') {
        toolCallResponse = await proxyHttpRequest(server, toolCallRequest);
      } else if (server.type === 'stdio') {
        toolCallResponse = await proxyStdioRequest(server, toolCallRequest);
      } else {
        res.status(501).json({
          jsonrpc: '2.0',
          id: request.id,
          error: {
            code: -32603,
            message: `Unsupported server type: ${server.type}`,
          },
        });
        return;
      }

      // Execute afterResponse plugin hooks
      const pluginManager = getPluginManager();
      if (pluginManager) {
        await pluginManager.afterResponse(req, res, toolCallResponse);
      }

      res.json(toolCallResponse);
      return;
    }

    // Method not found
    res.status(404).json({
      jsonrpc: '2.0',
      id: request.id,
      error: {
        code: -32601,
        message: `Method not found: ${method}`,
      },
    });
  } catch (error: any) {
    console.error('[MCP Hub] Error processing request:', error);
    res.status(500).json({
      jsonrpc: '2.0',
      id: req.body?.id || null,
      error: {
        code: -32603,
        message: 'Internal error',
        data: {
          message: error.message,
        },
      },
    });
  }
});

export default router;
