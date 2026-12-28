class Account
  def balance
    @balance
  end

  private

  def reset
    @balance = 0
  end

  def audit
    log(:audit)
  end

  def secret
    42
  end
end
