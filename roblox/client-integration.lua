-- Example call from the existing administrative panel's LocalScript.
-- Never place backend credentials or permission checks in this client script.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local commandEvent = ReplicatedStorage:WaitForChild("DripClientCommand")
local resultEvent = ReplicatedStorage:WaitForChild("DripClientResult")

local function requestKick(targetPlayer, reason)
	commandEvent:FireServer("kick", targetPlayer.UserId, {
		reason = reason,
	})
end

resultEvent.OnClientEvent:Connect(function(result)
	if result.accepted then
		print("Drip Client:", result.status or "queued", result.operationId, result.message)
	else
		warn("Drip Client request rejected:", result.message)
	end
end)

-- Call requestKick(targetPlayer, "Rule violation") from the existing panel.
