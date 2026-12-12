<?php
class Post extends Model
{
    use HasFactory, SoftDeletes {
        SoftDeletes::restore insteadof HasFactory;
    }

    protected $table = 'posts';

    public function author()
    {
        return $this->belongsTo(User::class);
    }
}
