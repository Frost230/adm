-- Place this Script in ServerScriptService. Configure the IDs and game-specific handlers.
local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local BACKEND_URL = "https://YOUR-DRIP-CLIENT.onrender.com"
local ADMIN_USER_IDS = {
	[12345678] = true,
}
local DASHBOARD_COMMANDS_ENABLED = true
local REQUEST_INTERVAL = 3

local SERVICE_SECRET = HttpService:GetSecret("DripBackendSecret")
local SERVER_ID = game.JobId ~= "" and game.JobId or ("studio-" .. HttpService:GenerateGUID(false))
local commandEvent = ReplicatedStorage:FindFirstChild("DripClientCommand")
if not commandEvent then
	commandEvent = Instance.new("RemoteEvent")
	commandEvent.Name = "DripClientCommand"
	commandEvent.Parent = ReplicatedStorage
end
local resultEvent = ReplicatedStorage:FindFirstChild("DripClientResult")
if not resultEvent then
	resultEvent = Instance.new("RemoteEvent")
	resultEvent.Name = "DripClientResult"
	resultEvent.Parent = ReplicatedStorage
end

local validCommands = {
	kick = true, ban = true, kill = true, killplus = true, fling = true,
	backrooms = true, freeze = true, unfreeze = true, jail = true,
	unjail = true, verifique = true,
}
local requesters = {}

local function apiRequest(method, path, body)
	local headers = {
		["x-drip-secret"] = SERVICE_SECRET,
		["x-drip-timestamp"] = tostring(os.time()),
		["x-drip-nonce"] = HttpService:GenerateGUID(false),
	}
	if body then
		headers["Content-Type"] = "application/json"
	end

	local ok, response = pcall(function()
		return HttpService:RequestAsync({
			Url = BACKEND_URL .. path,
			Method = method,
			Headers = headers,
			Body = body and HttpService:JSONEncode(body) or nil,
		})
	end)
	if not ok then
		return nil, tostring(response)
	end
	if not response.Success then
		return nil, ("Backend HTTP %d: %s"):format(response.StatusCode, response.Body)
	end

	local decodedOk, decoded = pcall(function()
		return HttpService:JSONDecode(response.Body)
	end)
	if not decodedOk then
		return nil, "Backend returned invalid JSON."
	end
	return decoded
end

local function validReason(value)
	return value == nil or (type(value) == "string" and #value <= 300)
end

local function enqueueFromPanel(player, command, targetUserId, params)
	if not ADMIN_USER_IDS[player.UserId] then
		return nil, "You are not allowed to use administrative commands."
	end
	if type(command) ~= "string" or not validCommands[command] then
		return nil, "Unsupported command."
	end
	if type(targetUserId) ~= "number" or targetUserId % 1 ~= 0 or targetUserId < 1 then
		return nil, "Invalid target UserId."
	end
	params = type(params) == "table" and params or {}
	if not validReason(params.reason) then
		return nil, "Reason must be a string of at most 300 characters."
	end
	for key in pairs(params) do
		if key ~= "reason" and key ~= "durationSeconds" then
			return nil, "Unsupported command parameter: " .. tostring(key)
		end
	end

	local body = {
		command = command,
		targetUserId = targetUserId,
		requestedBy = tostring(player.UserId),
		serverId = SERVER_ID,
		idempotencyKey = HttpService:GenerateGUID(false),
	}
	if params.reason then
		body.reason = params.reason
	end
	if command == "ban" then
		local duration = params.durationSeconds
		if type(duration) ~= "number" or duration % 1 ~= 0 or duration < 60 or duration > 315360000 then
			return nil, "Ban duration must be between 60 and 315360000 seconds."
		end
		body.durationSeconds = duration
	elseif params.durationSeconds ~= nil then
		return nil, "durationSeconds is only accepted for ban."
	end

	local result, err = apiRequest("POST", "/api/roblox/commands", body)
	if not result then
		return nil, err
	end
	requesters[result.operation.id] = player
	return result.operation.id
end

commandEvent.OnServerEvent:Connect(function(player, command, targetUserId, params)
	local operationId, err = enqueueFromPanel(player, command, targetUserId, params)
	if operationId then
		resultEvent:FireClient(player, {
			accepted = true,
			operationId = operationId,
			message = "Command queued for the game server.",
		})
	else
		resultEvent:FireClient(player, {
			accepted = false,
			message = err,
		})
	end
end)

local function findTarget(userId)
	return Players:GetPlayerByUserId(userId)
end

local function findCharacterParts(player)
	local character = player.Character
	if not character then
		error("Target has no active character.")
	end
	local humanoid = character:FindFirstChildOfClass("Humanoid")
	local root = character:FindFirstChild("HumanoidRootPart")
	if not humanoid or not root then
		error("Target character is missing its Humanoid or HumanoidRootPart.")
	end
	return character, humanoid, root
end

local function notConfigured(command)
	return function()
		error(("The %s handler must be configured for this experience."):format(command))
	end
end

-- Replace these handlers with the experience's own safe jail and teleport behavior.
local customHandlers = {
	killplus = notConfigured("killplus"),
	backrooms = notConfigured("backrooms"),
	jail = notConfigured("jail"),
	unjail = notConfigured("unjail"),
}

local handlers = {
	kick = function(target, _, operation)
		target:Kick(operation.reason or "Removed by a game administrator.")
		return "Player kicked."
	end,
	ban = function(_, _, operation)
		Players:BanAsync({
			UserIds = { operation.targetUserId },
			Duration = operation.durationSeconds,
			DisplayReason = operation.reason or "Banned by a game administrator.",
			PrivateReason = "Drip Client operation " .. operation.id,
			ExcludeAltAccounts = false,
			ApplyToUniverse = true,
		})
		return "Player banned."
	end,
	kill = function(target)
		local _, humanoid = findCharacterParts(target)
		humanoid.Health = 0
		return "Player eliminated."
	end,
	fling = function(target)
		local _, _, root = findCharacterParts(target)
		root:ApplyImpulse(Vector3.new(0, root.AssemblyMass * 1000, 0))
		return "Fling impulse applied."
	end,
	freeze = function(target)
		local _, _, root = findCharacterParts(target)
		root.Anchored = true
		return "Player frozen."
	end,
	unfreeze = function(target)
		local _, _, root = findCharacterParts(target)
		root.Anchored = false
		return "Player unfrozen."
	end,
	verifique = function()
		return "Player is present in this server."
	end,
}
for command, handler in pairs(customHandlers) do
	handlers[command] = handler
end

local function executeOperation(operation)
	if type(operation.targetUserId) ~= "number" or operation.targetUserId < 1 then
		error("Invalid target UserId in queued operation.")
	end
	if operation.source == "roblox" then
		local requesterId = tonumber(operation.requestedBy)
		if not requesterId or not ADMIN_USER_IDS[requesterId] then
			error("Requester is no longer an allowed Roblox administrator.")
		end
	elseif operation.source == "dashboard" then
		if not DASHBOARD_COMMANDS_ENABLED then
			error("Dashboard-originated commands are disabled on this server.")
		end
	else
		error("Unknown operation source.")
	end

	local handler = handlers[operation.command]
	if not handler then
		error("Unsupported command in queued operation.")
	end
	local target = findTarget(operation.targetUserId)
	if not target and operation.command ~= "ban" then
		error("Target player is not in this server.")
	end
	return handler(target, target and target.Character, operation)
end

local function reportResult(operation, status, message)
	local result, err = apiRequest("POST", "/api/roblox/commands/" .. operation.id .. "/result", {
		serverId = SERVER_ID,
		status = status,
		message = string.sub(message, 1, 500),
	})
	if not result then
		warn("Could not report Drip Client operation result: " .. tostring(err))
		return false
	end

	local requester = requesters[operation.id]
	if requester and requester.Parent == Players then
		resultEvent:FireClient(requester, {
			accepted = true,
			operationId = operation.id,
			status = status,
			message = message,
		})
	end
	requesters[operation.id] = nil
	return true
end

local function processOperation(operation)
	local ok, message = pcall(executeOperation, operation)
	local status = ok and "succeeded" or "failed"
	local resultMessage = ok and tostring(message) or tostring(message)
	reportResult(operation, status, resultMessage)
end

task.spawn(function()
	while true do
		local playerUserIds = {}
		for _, player in ipairs(Players:GetPlayers()) do
			table.insert(playerUserIds, player.UserId)
		end
		local _, err = apiRequest("POST", "/api/roblox/heartbeat", {
			serverId = SERVER_ID,
			playerUserIds = playerUserIds,
		})
		if err then
			warn("Drip Client heartbeat failed: " .. tostring(err))
		end
		task.wait(15)
	end
end)

while true do
	local ok, responseOrError, requestError = pcall(apiRequest, "GET", "/api/roblox/commands/next?serverId=" .. SERVER_ID)
	if ok and responseOrError and responseOrError.operation then
		task.spawn(processOperation, responseOrError.operation)
	elseif not ok then
		warn("Drip Client polling failed: " .. tostring(responseOrError))
	elseif responseOrError == nil then
		warn("Drip Client polling failed: " .. tostring(requestError or "No response from backend."))
	end
	task.wait(REQUEST_INTERVAL)
end
