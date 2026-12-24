<?php
class Post extends Model
{
    protected $table = 'posts';

    use HasFactory, SoftDeletes {
        SoftDeletes::restore insteadof HasFactory;
    }

    public function author()
    {
        return $this->belongsTo(User::class);
    }
}
